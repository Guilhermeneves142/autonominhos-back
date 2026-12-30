import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { familyScope } from '../common/auth/scope.js';
import { requireChild } from '../common/db/require-child.js';
import { AppError } from '../common/errors/app-error.js';
import { Clock } from '../common/time/clock.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  experienceSelect,
  toExperienceResponse,
  type ExperienceResponse,
} from './experiences.responses.js';
import type {
  CreateExperienceInput,
  SuggestExperienceInput,
  UpdateExperienceInput,
} from './experiences.schemas.js';

/** Experiências da loja (P04): só momentos em família, nunca objetos (ADR-0010). */
@Injectable()
export class ExperiencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
  ) {}

  /** A criança vê a loja e as próprias ideias; as dos irmãos, só depois de liberadas. */
  async list(user: AuthUser): Promise<{ items: ExperienceResponse[] }> {
    const rows = await this.prisma.experience.findMany({
      where: {
        ...familyScope(user),
        archivedAt: null,
        ...(user.role === 'child'
          ? {
              OR: [
                { status: 'active' as const },
                { suggestedByChildId: user.childId },
              ],
            }
          : {}),
      },
      select: experienceSelect,
      orderBy: [{ cost: 'asc' }, { id: 'asc' }],
    });
    return { items: rows.map(toExperienceResponse) };
  }

  async create(
    user: GuardianUser,
    input: CreateExperienceInput,
  ): Promise<ExperienceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.experience.create({
        data: { ...input, familyId: user.familyId, status: 'active' },
        select: experienceSelect,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'experience.created',
        summary: `Criou a experiência "${row.title}"`,
      });
      return toExperienceResponse(row);
    });
  }

  /** Numa sugestão, definir o custo é o "sim" do responsável: ela entra na loja. */
  async update(
    user: GuardianUser,
    id: string,
    input: UpdateExperienceInput,
  ): Promise<ExperienceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.experience.findFirst({
        where: { id, ...familyScope(user), archivedAt: null },
        select: { status: true },
      });
      if (!current) throw AppError.notFound('Experiência não encontrada.');
      const accepted =
        current.status === 'suggested' && input.cost !== undefined;
      const row = await tx.experience.update({
        where: { id },
        data: { ...input, ...(accepted ? { status: 'active' } : {}) },
        select: experienceSelect,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: accepted ? 'experience.accepted' : 'experience.updated',
        summary: accepted
          ? `Liberou na loja a ideia "${row.title}"`
          : `Editou a experiência "${row.title}"`,
      });
      return toExperienceResponse(row);
    });
  }

  /** Tirar da loja = arquivar: as trocas já feitas continuam valendo. */
  async archive(user: GuardianUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.experience.findFirst({
        where: { id, ...familyScope(user) },
        select: { title: true, archivedAt: true },
      });
      if (!current) throw AppError.notFound('Experiência não encontrada.');
      if (current.archivedAt) return; // idempotente
      await tx.experience.update({
        where: { id },
        data: { archivedAt: this.clock.now() },
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'experience.archived',
        summary: `Tirou da loja a experiência "${current.title}"`,
      });
    });
  }

  /** "Tenho uma ideia": fica fora da loja até um responsável definir o custo. */
  async suggest(
    user: AuthUser,
    childId: string,
    input: SuggestExperienceInput,
  ): Promise<ExperienceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const child = await requireChild(tx, user, childId);
      const row = await tx.experience.create({
        data: {
          ...input,
          familyId: user.familyId,
          cost: 0,
          status: 'suggested',
          suggestedByChildId: childId,
        },
        select: experienceSelect,
      });
      await this.notifications.notify(tx, {
        familyId: user.familyId,
        childId,
        kind: 'redemption',
        title: `${child.name} sugeriu uma experiência`,
        body: `"${row.title}". Defina um valor em pontos para liberar.`,
        refId: row.id,
      });
      return toExperienceResponse(row);
    });
  }
}
