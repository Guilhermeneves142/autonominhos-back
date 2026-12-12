import { Injectable } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';
import { lockChild, type Db, type Tx } from '../common/db/tx.js';
import type { ActorKind, PointReason } from '../generated/prisma/client.js';

export interface LedgerEntryInput {
  familyId: string;
  childId: string;
  reason: PointReason;
  /** Occurrence, redemption or idempotency key: at most one entry per refId (R4). */
  refId: string;
  actorKind: ActorKind;
  actorId: string | null;
  note?: string;
}

/**
 * Points ledger (ADR-0006): the ONLY place that writes to `point_entries`.
 * Insert-only; the balance is always the sum (R1). Every write method receives
 * the caller's `tx`: the entry joins the same transaction as the action that produced it.
 *
 * Used by: tasks (finishing with `auto` confirmation), approvals (approve),
 * points (redemptions and bonuses, module 3).
 */
@Injectable()
export class LedgerService {
  /**
   * Credits points. Idempotent: if an entry with this `refId` already exists, it does nothing
   * and returns `created: false` (ON CONFLICT DO NOTHING: it does not abort the transaction).
   * A credit of 0 points writes no row (the database CHECK forbids amount = 0).
   */
  async credit(
    tx: Tx,
    input: LedgerEntryInput & { amount: number },
  ): Promise<{ created: boolean }> {
    if (input.amount < 0)
      throw new Error(
        'credit() takes a positive amount; use debit() for redemptions.',
      );
    if (input.amount === 0) return { created: false };
    const result = await tx.pointEntry.createMany({
      data: [input],
      skipDuplicates: true,
    });
    return { created: result.count === 1 };
  }

  /**
   * Debits points (redemption, R2). Locks the child, checks the balance and writes, all in the `tx`.
   * Idempotent by `refId`, like the credit. Balance lower than the amount = 422 INSUFFICIENT_BALANCE.
   */
  async debit(
    tx: Tx,
    input: LedgerEntryInput & { amount: number },
  ): Promise<{ created: boolean }> {
    if (input.amount <= 0)
      throw new Error(
        'debit() takes the amount to remove, as a positive number.',
      );
    if (!(await lockChild(tx, input.familyId, input.childId))) {
      throw AppError.notFound('Criança não encontrada.');
    }
    const already = await tx.pointEntry.findUnique({
      where: { refId: input.refId },
      select: { id: true },
    });
    if (already) return { created: false };
    const current = await this.balance(tx, input.familyId, input.childId);
    if (current < input.amount) {
      throw AppError.unprocessable(
        'INSUFFICIENT_BALANCE',
        'Ainda faltam alguns pontos para essa troca.',
      );
    }
    await tx.pointEntry.create({ data: { ...input, amount: -input.amount } });
    return { created: true };
  }

  /** Balance = sum of the ledger (R1). */
  async balance(db: Db, familyId: string, childId: string): Promise<number> {
    const result = await db.pointEntry.aggregate({
      where: { familyId, childId },
      _sum: { amount: true },
    });
    return result._sum.amount ?? 0;
  }
}
