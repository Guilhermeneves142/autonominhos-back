import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Transaction pattern (rule 3 of CLAUDE.md, ADR-0019):
 *
 *   return this.prisma.$transaction(async (tx) => {
 *     await lockChild(tx, user.familyId, childId);      // if it will read and write the balance
 *     await this.ledger.credit(tx, {...});              // other services receive the `tx`
 *     await recordAudit(tx, {...});
 *   });
 *
 * - Inside the callback use only `tx` (never `this.prisma`: that would be another connection, outside the transaction).
 * - A method that takes part in another module's transaction receives `tx: Tx` as its 1st parameter.
 * - No HTTP, queue or long waits in there. A Notification is a database row: that is fine.
 */
export type Tx = Prisma.TransactionClient;

/** A client that works inside or outside a transaction. */
export type Db = Tx | PrismaService;

/**
 * Locks the child's row until the end of the transaction (SELECT … FOR UPDATE).
 * Serializes the same child's point operations: two redemption requests at the same
 * time do not both pass the balance check (R2).
 * Returns false if the child does not exist in this family.
 */
export async function lockChild(
  tx: Tx,
  familyId: string,
  childId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM children WHERE id = ${childId}::uuid AND family_id = ${familyId}::uuid FOR UPDATE`;
  return rows.length > 0;
}
