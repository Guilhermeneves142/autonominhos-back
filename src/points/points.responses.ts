import { z } from 'zod';
import { pageSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

export const balanceResponseSchema = z
  .object({
    childId: uuidSchema,
    /** Soma do extrato (R1). */
    balance: z.number().int(),
  })
  .meta({ id: 'PointsBalance' });
export type BalanceResponse = z.infer<typeof balanceResponseSchema>;

export const pointEntryResponseSchema = z
  .object({
    id: uuidSchema,
    childId: uuidSchema,
    /** + ganho, - troca. */
    amount: z.number().int(),
    reason: z.enum(['task', 'redemption', 'bonus']),
    /** Ocorrência, troca ou bônus que gerou o lançamento. */
    refId: uuidSchema,
    note: z.string().nullable(),
    createdAt: instantSchema,
  })
  .meta({ id: 'PointEntry' });
export type PointEntryResponse = z.infer<typeof pointEntryResponseSchema>;
export const pointEntryPageSchema = pageSchema(
  pointEntryResponseSchema,
  'PointEntryPage',
);

export const pointEntrySelect = {
  id: true,
  childId: true,
  amount: true,
  reason: true,
  refId: true,
  note: true,
  createdAt: true,
} as const satisfies Prisma.PointEntrySelect;

export function toPointEntryResponse(
  row: Prisma.PointEntryGetPayload<{ select: typeof pointEntrySelect }>,
): PointEntryResponse {
  return { ...row, createdAt: row.createdAt.toISOString() };
}
