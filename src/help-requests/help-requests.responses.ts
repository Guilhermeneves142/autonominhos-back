import { z } from 'zod';
import { pageSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

export const helpRequestResponseSchema = z
  .object({
    id: uuidSchema,
    occurrenceId: uuidSchema,
    childId: uuidSchema,
    taskTitle: z.string(),
    createdAt: instantSchema,
    /** Quando alguém disse "estou indo"; nulo enquanto ninguém respondeu. */
    acknowledgedAt: instantSchema.nullable(),
    acknowledgedByName: z.string().nullable(),
  })
  .meta({ id: 'HelpRequest' });
export type HelpRequestResponse = z.infer<typeof helpRequestResponseSchema>;
export const helpRequestPageSchema = pageSchema(
  helpRequestResponseSchema,
  'HelpRequestPage',
);

export const helpRequestSelect = {
  id: true,
  occurrenceId: true,
  childId: true,
  createdAt: true,
  acknowledgedAt: true,
  acknowledgedBy: { select: { displayName: true } },
  occurrence: { select: { template: { select: { title: true } } } },
} as const satisfies Prisma.HelpRequestSelect;

export function toHelpRequestResponse(
  row: Prisma.HelpRequestGetPayload<{ select: typeof helpRequestSelect }>,
): HelpRequestResponse {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    childId: row.childId,
    taskTitle: row.occurrence.template.title,
    createdAt: row.createdAt.toISOString(),
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    acknowledgedByName: row.acknowledgedBy?.displayName ?? null,
  };
}
