import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { assertSameChild, childScope } from '../common/auth/scope.js';
import { lockChild, type Tx } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import {
  daysBetween,
  fromDbDate,
  todayIn,
  toDbDate,
  type CivilDate,
} from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CompletionService } from '../points/completion.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  compareOccurrences,
  occurrenceSelect,
  parseSteps,
  toOccurrenceResponse,
  type AgendaResponse,
  type OccurrenceResponse,
} from './tasks.responses.js';
import {
  decideTransition,
  defaultRange,
  invalidTransitionMessage,
  MAX_AGENDA_DAYS,
  planOccurrences,
  type TaskEvent,
} from './tasks.rules.js';
import type {
  AgendaQuery,
  FinishOccurrenceInput,
  UpdateOccurrenceInput,
} from './tasks.schemas.js';

/** Ações que a criança (ou o responsável, no aparelho compartilhado) faz numa ocorrência. */
export type ChildAction = Extract<
  TaskEvent,
  'start' | 'pause' | 'resume' | 'finish' | 'retry'
>;

/**
 * Ocorrências: agenda (geração sob demanda) e máquina de estados (docs/05-dominio.md).
 * Aprovar e devolver ficam no módulo de aprovações, que usa `decideTransition` e o CompletionService
 * do mesmo jeito que `finish` faz aqui.
 */
@Injectable()
export class OccurrencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly completion: CompletionService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Linha do tempo de uma criança num intervalo (padrão: hoje). */
  async agenda(
    user: AuthUser,
    childId: string,
    query: AgendaQuery,
  ): Promise<AgendaResponse> {
    assertSameChild(user, childId);
    const { today, timezone } = await familyToday(
      this.prisma,
      this.clock,
      user.familyId,
    );
    const { from, to } = defaultRange(today, query.from, query.to);
    if (daysBetween(from, to) >= MAX_AGENDA_DAYS) {
      throw AppError.badRequest(
        `Peça no máximo ${MAX_AGENDA_DAYS} dias de cada vez.`,
        [
          {
            path: 'to',
            message: `Intervalo maior que ${MAX_AGENDA_DAYS} dias`,
          },
        ],
      );
    }
    const child = await this.prisma.child.findFirst({
      where: { id: childId, familyId: user.familyId },
      select: { id: true },
    });
    if (!child) throw AppError.notFound('Criança não encontrada.');

    await this.sync(user.familyId, timezone, [childId], from, to, today);

    const rows = await this.prisma.taskOccurrence.findMany({
      where: {
        familyId: user.familyId,
        childId,
        date: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: occurrenceSelect,
    });
    return {
      today,
      timezone,
      items: rows.map(toOccurrenceResponse).sort(compareOccurrences),
    };
  }

  async get(user: AuthUser, id: string): Promise<OccurrenceResponse> {
    const row = await this.prisma.taskOccurrence.findFirst({
      where: { id, ...childScope(user) },
      select: occurrenceSelect,
    });
    if (!row) throw AppError.notFound('Tarefa não encontrada.');
    return toOccurrenceResponse(row);
  }

  /** Progresso da Tarefa guiada e "Eu escolho a ordem". Não muda o estado. */
  async update(
    user: AuthUser,
    id: string,
    input: UpdateOccurrenceInput,
  ): Promise<OccurrenceResponse> {
    const current = await this.prisma.taskOccurrence.findFirst({
      where: { id, ...childScope(user) },
      select: { status: true, template: { select: { steps: true } } },
    });
    if (!current) throw AppError.notFound('Tarefa não encontrada.');
    if (current.status === 'completed' || current.status === 'missed') {
      throw AppError.conflict(
        'INVALID_TRANSITION',
        invalidTransitionMessage(current.status),
      );
    }
    if (input.completedSteps)
      assertKnownSteps(input.completedSteps, current.template.steps);
    // `status` no where: se mudou no meio do caminho, nada é gravado.
    const result = await this.prisma.taskOccurrence.updateMany({
      where: { id, familyId: user.familyId, status: current.status },
      data: input,
    });
    if (result.count === 0)
      throw AppError.conflict(
        'CONFLICT',
        'Essa tarefa mudou agora há pouco. Atualize a tela.',
      );
    return this.get(user, id);
  }

  /**
   * Aplica uma ação da criança. Idempotente: repetir a ação que já aconteceu responde 200
   * sem efeito; transição que não existe = 409 INVALID_TRANSITION.
   * Terminar uma tarefa `auto` conclui na hora e credita os pontos (uma vez só, R4).
   */
  async act(
    user: AuthUser,
    id: string,
    action: ChildAction,
    input: FinishOccurrenceInput = {},
  ): Promise<OccurrenceResponse> {
    await this.prisma.$transaction(async (tx) => {
      const occurrence = await tx.taskOccurrence.findFirst({
        where: { id, ...childScope(user) },
        select: {
          id: true,
          familyId: true,
          childId: true,
          templateId: true,
          date: true,
          status: true,
          startedAt: true,
          family: { select: { timezone: true } },
          child: { select: { name: true } },
          template: {
            select: {
              title: true,
              confirmationLevel: true,
              points: true,
              choiceGroupId: true,
              steps: true,
              skill: { select: { id: true, name: true } },
            },
          },
        },
      });
      if (!occurrence) throw AppError.notFound('Tarefa não encontrada.');

      const decision = decideTransition(
        occurrence.status,
        action,
        occurrence.template.confirmationLevel,
      );
      if (decision.kind === 'noop') return;
      if (decision.kind === 'invalid') {
        throw AppError.conflict(
          'INVALID_TRANSITION',
          invalidTransitionMessage(occurrence.status),
        );
      }

      const now = this.clock.now();
      const date = fromDbDate(occurrence.date);
      if (action === 'start') {
        if (date !== todayIn(occurrence.family.timezone, now)) {
          throw AppError.unprocessable(
            'NOT_TODAY',
            'Essa tarefa é de outro dia. Vamos ver as de hoje?',
          );
        }
        if (occurrence.template.choiceGroupId) {
          // Trava a criança: duas opções do bloco iniciadas ao mesmo tempo não passam as duas.
          await lockChild(tx, occurrence.familyId, occurrence.childId);
          await this.assertNoOtherChoice(
            tx,
            occurrence.familyId,
            occurrence.childId,
            occurrence.template.choiceGroupId,
            date,
            id,
          );
        }
      }
      if (action === 'finish' && input.completedSteps) {
        assertKnownSteps(input.completedSteps, occurrence.template.steps);
      }

      const data: Prisma.TaskOccurrenceUpdateManyMutationInput = {
        status: decision.to,
      };
      if (action === 'start' && !occurrence.startedAt) data.startedAt = now;
      if (action === 'finish') {
        if (input.completedSteps) data.completedSteps = input.completedSteps;
        if (input.evidencePath) data.evidencePath = input.evidencePath;
        data.submittedAt = now;
      }
      if (decision.to === 'completed') data.completedAt = now;

      const result = await tx.taskOccurrence.updateMany({
        where: { id, familyId: occurrence.familyId, status: decision.from },
        data,
      });
      if (result.count === 0)
        throw AppError.conflict(
          'CONFLICT',
          'Essa tarefa mudou agora há pouco. Atualize a tela.',
        );

      if (decision.to === 'submitted') {
        await this.notifications.notify(tx, {
          familyId: occurrence.familyId,
          childId: occurrence.childId,
          kind: 'submitted',
          title: `${occurrence.child.name} enviou uma tarefa`,
          body: `"${occurrence.template.title}" está esperando você confirmar.`,
          refId: occurrence.id,
        });
      }
      if (decision.to === 'completed') {
        await this.completion.complete(tx, user, {
          id: occurrence.id,
          familyId: occurrence.familyId,
          childId: occurrence.childId,
          childName: occurrence.child.name,
          points: occurrence.template.points,
          skill: occurrence.template.skill,
        });
      }
    });
    return this.get(user, id);
  }

  /**
   * Garante as ocorrências do intervalo e fecha os dias que já acabaram (ADR-0020):
   * - cria as que faltam (a unique (template, criança, dia) ignora as que existem);
   * - `scheduled` de dia anterior a hoje vira `missed` (end_day; sem pontos, R10 não pune).
   * Pode ser chamado por qualquer leitura de agenda (o módulo de aprovações e o resumo diário também).
   */
  async sync(
    familyId: string,
    timezone: string,
    childIds: string[],
    from: CivilDate,
    to: CivilDate,
    today: CivilDate,
  ) {
    const templates = await this.prisma.taskTemplate.findMany({
      where: {
        familyId,
        archivedAt: null,
        assignments: { some: { childId: { in: childIds } } },
      },
      select: {
        id: true,
        weekdays: true,
        createdAt: true,
        assignments: {
          where: { childId: { in: childIds } },
          select: { childId: true },
        },
      },
    });
    const planned = planOccurrences(
      templates.map((t) => ({
        id: t.id,
        weekdays: t.weekdays,
        firstDay: todayIn(timezone, t.createdAt),
        childIds: t.assignments.map((a) => a.childId),
      })),
      from,
      to,
    );
    if (planned.length > 0) {
      await this.prisma.taskOccurrence.createMany({
        data: planned.map((p) => ({
          familyId,
          templateId: p.templateId,
          childId: p.childId,
          date: toDbDate(p.date),
        })),
        skipDuplicates: true,
      });
    }
    await this.prisma.taskOccurrence.updateMany({
      where: {
        familyId,
        childId: { in: childIds },
        status: 'scheduled',
        date: { lt: toDbDate(today) },
      },
      data: { status: 'missed' },
    });
  }

  /** R6: no bloco "Eu escolho", só uma opção sai de "agendada" por dia. */
  private async assertNoOtherChoice(
    tx: Tx,
    familyId: string,
    childId: string,
    choiceGroupId: string,
    date: CivilDate,
    exceptId: string,
  ): Promise<void> {
    const other = await tx.taskOccurrence.findFirst({
      where: {
        familyId,
        childId,
        date: toDbDate(date),
        id: { not: exceptId },
        status: { notIn: ['scheduled', 'missed'] },
        template: { choiceGroupId },
      },
      select: { id: true },
    });
    if (other) {
      throw AppError.unprocessable(
        'CHOICE_ALREADY_MADE',
        'Você já escolheu outra atividade desse bloco hoje.',
      );
    }
  }
}

function assertKnownSteps(completed: string[], steps: Prisma.JsonValue): void {
  const known = new Set(parseSteps(steps).map((s) => s.id));
  const unknown = completed.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw AppError.unprocessable(
      'BUSINESS_RULE',
      'Algumas etapas não fazem parte dessa tarefa.',
      unknown.map((id) => ({
        path: 'completedSteps',
        message: `Etapa desconhecida: ${id}`,
      })),
    );
  }
}
