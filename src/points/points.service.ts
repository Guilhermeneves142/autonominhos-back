import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { actorOf } from '../common/auth/scope.js';
import { requireChild } from '../common/db/require-child.js';
import { AppError } from '../common/errors/app-error.js';
import {
  cursorWhere,
  toPage,
  type Page,
  type PageQuery,
} from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LedgerService } from './ledger.service.js';
import {
  pointEntrySelect,
  toPointEntryResponse,
  type BalanceResponse,
  type PointEntryResponse,
} from './points.responses.js';
import type { CreateBonusInput } from './points.schemas.js';

/** Saldo, extrato e bônus. Quem grava no extrato é sempre o LedgerService. */
@Injectable()
export class PointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  async balance(user: AuthUser, childId: string): Promise<BalanceResponse> {
    await requireChild(this.prisma, user, childId);
    return {
      childId,
      balance: await this.ledger.balance(this.prisma, user.familyId, childId),
    };
  }

  async entries(
    user: AuthUser,
    childId: string,
    page: PageQuery,
  ): Promise<Page<PointEntryResponse>> {
    await requireChild(this.prisma, user, childId);
    const rows = await this.prisma.pointEntry.findMany({
      where: { familyId: user.familyId, childId, ...cursorWhere(page) },
      select: pointEntrySelect,
      orderBy: { id: 'desc' },
      take: page.limit + 1,
    });
    return toPage(rows, page.limit, toPointEntryResponse);
  }

  /** Pontos extras por algo fora da rotina. Repetir a mesma chave não credita de novo. */
  async giveBonus(
    user: GuardianUser,
    childId: string,
    key: string,
    input: CreateBonusInput,
  ): Promise<PointEntryResponse> {
    return this.prisma.$transaction(async (tx) => {
      const child = await requireChild(tx, user, childId);
      const { created } = await this.ledger.credit(tx, {
        familyId: user.familyId,
        childId,
        amount: input.amount,
        reason: 'bonus',
        refId: key,
        note: input.note,
        ...actorOf(user),
      });
      if (created) {
        await recordAudit(tx, {
          familyId: user.familyId,
          guardianId: user.id,
          action: 'points.bonus',
          summary: `Deu ${input.amount} pontos extras para ${child.name}: ${input.note}`,
        });
      }
      const entry = await tx.pointEntry.findFirst({
        where: {
          refId: key,
          familyId: user.familyId,
          childId,
          reason: 'bonus',
        },
        select: pointEntrySelect,
      });
      if (!entry)
        throw AppError.conflict(
          'CONFLICT',
          'Essa chave já foi usada em outra ação. Tente de novo.',
        );
      return toPointEntryResponse(entry);
    });
  }
}
