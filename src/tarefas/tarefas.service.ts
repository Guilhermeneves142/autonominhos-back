import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { familyScope } from '../common/auth/scope.js';
import type { Tx } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import { toDbDate } from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  templateSelect,
  toTemplateResponse,
  type ChoiceGroupResponse,
  type Step,
  type TemplateResponse,
} from './tarefas.responses.js';
import type {
  ChoiceGroupInput,
  CreateTemplateInput,
  ListTemplatesQuery,
  UpdateTemplateInput,
} from './tarefas.schemas.js';

/** R6: um bloco "Eu escolho" tem no máximo 3 opções. */
export const MAX_CHOICES = 3;

/**
 * Modelos de tarefa (P03) e blocos "Eu escolho". Só responsáveis.
 * Gabarito de módulo (ADR-0019): escopo por família no `where`, transação com auditoria,
 * erros com AppError, resposta sempre pelo mapper.
 */
@Injectable()
export class TarefasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async list(
    user: GuardianUser,
    query: ListTemplatesQuery,
  ): Promise<{ items: TemplateResponse[] }> {
    const rows = await this.prisma.taskTemplate.findMany({
      where: {
        ...familyScope(user),
        archivedAt: query.archived ? { not: null } : null,
        ...(query.childId
          ? { assignments: { some: { childId: query.childId } } }
          : {}),
      },
      select: templateSelect,
      orderBy: [{ period: 'asc' }, { time: 'asc' }, { id: 'asc' }],
    });
    return { items: rows.map(toTemplateResponse) };
  }

  async get(user: GuardianUser, id: string): Promise<TemplateResponse> {
    const row = await this.prisma.taskTemplate.findFirst({
      where: { id, ...familyScope(user) },
      select: templateSelect,
    });
    if (!row) throw AppError.notFound('Tarefa não encontrada.');
    return toTemplateResponse(row);
  }

  async create(
    user: GuardianUser,
    input: CreateTemplateInput,
  ): Promise<TemplateResponse> {
    const id = await this.prisma.$transaction(async (tx) => {
      await this.assertSkill(tx, user.familyId, input.skillId);
      if (input.choiceGroupId)
        await this.assertChoiceGroup(tx, user.familyId, input.choiceGroupId);
      const { childIds, steps, choiceGroupId, ...fields } = input;
      const template = await tx.taskTemplate.create({
        data: {
          ...fields,
          familyId: user.familyId,
          choiceGroupId: choiceGroupId ?? null,
          steps: normalizeSteps(steps),
          // Pelo Clock: o modelo só gera ocorrências a partir do dia em que foi criado.
          createdAt: this.clock.now(),
        },
        select: { id: true },
      });
      // FK composta (child_id, family_id): criança de outra família vira P2003 → 422.
      await tx.taskAssignment.createMany({
        data: childIds.map((childId) => ({
          templateId: template.id,
          childId,
          familyId: user.familyId,
        })),
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'tarefa.criada',
        summary: `Criou a tarefa "${input.title}"`,
      });
      return template.id;
    });
    return this.get(user, id);
  }

  async update(
    user: GuardianUser,
    id: string,
    input: UpdateTemplateInput,
  ): Promise<TemplateResponse> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.taskTemplate.findFirst({
        where: { id, ...familyScope(user) },
        select: { title: true, archivedAt: true, choiceGroupId: true },
      });
      if (!current) throw AppError.notFound('Tarefa não encontrada.');
      if (current.archivedAt)
        throw AppError.conflict('CONFLITO', 'Essa tarefa está arquivada.');
      if (input.skillId)
        await this.assertSkill(tx, user.familyId, input.skillId);
      if (
        input.choiceGroupId &&
        input.choiceGroupId !== current.choiceGroupId
      ) {
        await this.assertChoiceGroup(tx, user.familyId, input.choiceGroupId);
      }

      const { childIds, steps, ...fields } = input;
      await tx.taskTemplate.update({
        where: { id },
        data: { ...fields, ...(steps ? { steps: normalizeSteps(steps) } : {}) },
      });
      if (childIds) {
        await tx.taskAssignment.deleteMany({
          where: { templateId: id, childId: { notIn: childIds } },
        });
        await tx.taskAssignment.createMany({
          data: childIds.map((childId) => ({
            templateId: id,
            childId,
            familyId: user.familyId,
          })),
          skipDuplicates: true,
        });
      }
      await this.dropFutureOccurrences(tx, user.familyId, id);
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'tarefa.alterada',
        summary: `Alterou a tarefa "${input.title ?? current.title}"`,
      });
    });
    return this.get(user, id);
  }

  /** "Apagar" = arquivar (ADR-0020): o histórico e o extrato continuam apontando para o modelo. */
  async archive(user: GuardianUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.taskTemplate.findFirst({
        where: { id, ...familyScope(user) },
        select: { title: true, archivedAt: true },
      });
      if (!current) throw AppError.notFound('Tarefa não encontrada.');
      if (current.archivedAt) return; // idempotente
      await tx.taskTemplate.update({
        where: { id },
        data: { archivedAt: this.clock.now(), choiceGroupId: null },
      });
      await this.dropFutureOccurrences(tx, user.familyId, id);
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'tarefa.arquivada',
        summary: `Arquivou a tarefa "${current.title}"`,
      });
    });
  }

  // ---------- Blocos "Eu escolho" ----------

  async listChoiceGroups(
    user: GuardianUser,
  ): Promise<{ items: ChoiceGroupResponse[] }> {
    const rows = await this.prisma.choiceGroup.findMany({
      where: familyScope(user),
      select: choiceGroupSelect,
      orderBy: { createdAt: 'asc' },
    });
    return { items: rows.map(toChoiceGroupResponse) };
  }

  async createChoiceGroup(
    user: GuardianUser,
    input: ChoiceGroupInput,
  ): Promise<ChoiceGroupResponse> {
    const row = await this.prisma.choiceGroup.create({
      data: { familyId: user.familyId, title: input.title },
      select: choiceGroupSelect,
    });
    return toChoiceGroupResponse(row);
  }

  async updateChoiceGroup(
    user: GuardianUser,
    id: string,
    input: ChoiceGroupInput,
  ): Promise<ChoiceGroupResponse> {
    const result = await this.prisma.choiceGroup.updateMany({
      where: { id, ...familyScope(user) },
      data: input,
    });
    if (result.count === 0) throw AppError.notFound('Bloco não encontrado.');
    const row = await this.prisma.choiceGroup.findUniqueOrThrow({
      where: { id },
      select: choiceGroupSelect,
    });
    return toChoiceGroupResponse(row);
  }

  /** As tarefas do bloco continuam existindo, só saem do bloco (FK SetNull). */
  async deleteChoiceGroup(user: GuardianUser, id: string): Promise<void> {
    const result = await this.prisma.choiceGroup.deleteMany({
      where: { id, ...familyScope(user) },
    });
    if (result.count === 0) throw AppError.notFound('Bloco não encontrado.');
  }

  // ---------- regras de apoio ----------

  /** A habilidade precisa ser padrão do app (family_id nulo) ou desta família. */
  private async assertSkill(
    tx: Tx,
    familyId: string,
    skillId: string,
  ): Promise<void> {
    const skill = await tx.skill.findFirst({
      where: { id: skillId, OR: [{ familyId: null }, { familyId }] },
      select: { id: true },
    });
    if (!skill)
      throw AppError.unprocessable(
        'REFERENCIA_INVALIDA',
        'Escolha uma habilidade da lista.',
      );
  }

  private async assertChoiceGroup(
    tx: Tx,
    familyId: string,
    choiceGroupId: string,
  ): Promise<void> {
    const group = await tx.choiceGroup.findFirst({
      where: { id: choiceGroupId, familyId },
      select: {
        _count: { select: { templates: { where: { archivedAt: null } } } },
      },
    });
    if (!group)
      throw AppError.unprocessable(
        'REFERENCIA_INVALIDA',
        'Esse bloco "Eu escolho" não existe mais.',
      );
    if (group._count.templates >= MAX_CHOICES) {
      throw AppError.unprocessable(
        'REGRA_DE_NEGOCIO',
        `Um bloco "Eu escolho" tem no máximo ${MAX_CHOICES} opções.`,
      );
    }
  }

  /**
   * Ocorrências ainda não começadas de hoje em diante são recriadas na próxima leitura
   * da agenda, já com o modelo novo (ADR-0020). As que já começaram ficam como estão.
   */
  private async dropFutureOccurrences(
    tx: Tx,
    familyId: string,
    templateId: string,
  ): Promise<void> {
    const { today } = await familyToday(tx, this.clock, familyId);
    await tx.taskOccurrence.deleteMany({
      where: {
        familyId,
        templateId,
        status: 'agendada',
        date: { gte: toDbDate(today) },
      },
    });
  }
}

const choiceGroupSelect = {
  id: true,
  title: true,
  templates: {
    where: { archivedAt: null },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  },
} as const;

function toChoiceGroupResponse(row: {
  id: string;
  title: string;
  templates: { id: string }[];
}): ChoiceGroupResponse {
  return {
    id: row.id,
    title: row.title,
    templateIds: row.templates.map((t) => t.id),
  };
}

/** Etapa sem id ganha um: as ocorrências guardam os ids das etapas feitas. */
function normalizeSteps(
  steps: { id?: string; label: string; icon?: string }[],
): Step[] {
  return steps.map((step) => ({
    id: step.id ?? randomUUID().slice(0, 8),
    label: step.label,
    ...(step.icon ? { icon: step.icon } : {}),
  }));
}
