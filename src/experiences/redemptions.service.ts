import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { actorOf, childScope, familyScope } from '../common/auth/scope.js';
import { requireChild } from '../common/db/require-child.js';
import { lockChild } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import { cursorWhere, toPage, type Page } from '../common/http/pagination.js';
import { Clock } from '../common/time/clock.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { LedgerService } from '../points/ledger.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  redemptionSelect,
  toRedemptionResponse,
  type RedemptionResponse,
} from './experiences.responses.js';
import type {
  ListRedemptionsQuery,
  RedeemInput,
} from './experiences.schemas.js';

/** Trocas de pontos por experiências (C06, R2). Gastam pontos, nunca XP. */
@Injectable()
export class RedemptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    user: AuthUser,
    query: ListRedemptionsQuery,
  ): Promise<Page<RedemptionResponse>> {
    const rows = await this.prisma.redemption.findMany({
      where: {
        // AND: o filtro da query nunca substitui o escopo da criança.
        AND: [
          childScope(user),
          query.childId ? { childId: query.childId } : {},
        ],
        ...cursorWhere(query),
        ...(query.status ? { status: query.status } : {}),
      },
      select: redemptionSelect,
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    return toPage(rows, query.limit, toRedemptionResponse);
  }

  /**
   * Troca pontos: confere o saldo, debita e avisa, tudo numa transação. A `key` é o id da troca:
   * repetir a mesma devolve a primeira, sem debitar de novo.
   */
  async redeem(
    user: AuthUser,
    childId: string,
    key: string,
    input: RedeemInput,
  ): Promise<RedemptionResponse> {
    return this.prisma.$transaction(async (tx) => {
      const child = await requireChild(tx, user, childId);
      await lockChild(tx, user.familyId, childId);
      const existing = await tx.redemption.findUnique({
        where: { id: key },
        select: { ...redemptionSelect, familyId: true },
      });
      if (existing) {
        const { familyId, ...redemption } = existing;
        if (
          familyId !== user.familyId ||
          redemption.childId !== childId ||
          redemption.experienceId !== input.experienceId
        ) {
          throw AppError.conflict(
            'CONFLICT',
            'Essa chave já foi usada em outra troca. Tente de novo.',
          );
        }
        return toRedemptionResponse(redemption);
      }

      const experience = await tx.experience.findFirst({
        where: {
          id: input.experienceId,
          ...familyScope(user),
          status: 'active',
          archivedAt: null,
        },
        select: { id: true, title: true, cost: true },
      });
      if (!experience)
        throw AppError.unprocessable(
          'INVALID_REFERENCE',
          'Essa experiência não está mais na loja.',
        );
      await this.ledger.debit(tx, {
        familyId: user.familyId,
        childId,
        amount: experience.cost,
        reason: 'redemption',
        refId: key,
        ...actorOf(user),
      });
      const row = await tx.redemption.create({
        data: {
          id: key,
          familyId: user.familyId,
          experienceId: experience.id,
          childId,
          cost: experience.cost,
          createdAt: this.clock.now(),
        },
        select: redemptionSelect,
      });
      await this.notifications.notify(tx, {
        familyId: user.familyId,
        childId,
        kind: 'redemption',
        title: `${child.name} trocou pontos`,
        body: `${experience.title} · combinar um dia.`,
        refId: key,
      });
      return toRedemptionResponse(row);
    });
  }

  /** O momento aconteceu. Repetir não muda nada. */
  async fulfill(user: GuardianUser, id: string): Promise<RedemptionResponse> {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.redemption.updateMany({
        where: { id, ...familyScope(user), status: 'pending' },
        data: {
          status: 'fulfilled',
          fulfilledAt: this.clock.now(),
          fulfilledById: user.id,
        },
      });
      const row = await tx.redemption.findFirst({
        where: { id, ...familyScope(user) },
        select: { ...redemptionSelect, child: { select: { name: true } } },
      });
      if (!row) throw AppError.notFound('Troca não encontrada.');
      const { child, ...redemption } = row;
      if (result.count === 1) {
        await recordAudit(tx, {
          familyId: user.familyId,
          guardianId: user.id,
          action: 'redemption.fulfilled',
          summary: `Marcou "${row.experience.title}" com ${child.name} como realizada`,
        });
      }
      return toRedemptionResponse(redemption);
    });
  }
}
