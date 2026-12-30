import { z } from 'zod';
import { listSchema, pageSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';
import { occurrenceResponseSchema } from '../tasks/tasks.responses.js';

/** A fila é de ocorrências enviadas; aprovar devolve as mesmas, já concluídas. */
export const occurrenceListSchema = listSchema(
  occurrenceResponseSchema,
  'OccurrenceList',
);

/** Uma decisão no histórico de quem aprovou (P05). */
export const approvalResponseSchema = z
  .object({
    id: uuidSchema,
    occurrenceId: uuidSchema,
    decision: z.enum(['approved', 'try_again']),
    note: z.string().nullable(),
    guardianName: z.string(),
    childId: uuidSchema,
    childName: z.string(),
    taskTitle: z.string(),
    createdAt: instantSchema,
  })
  .meta({ id: 'Approval' });
export type ApprovalResponse = z.infer<typeof approvalResponseSchema>;
export const approvalPageSchema = pageSchema(
  approvalResponseSchema,
  'ApprovalPage',
);

export const approvalSelect = {
  id: true,
  occurrenceId: true,
  decision: true,
  note: true,
  createdAt: true,
  guardian: { select: { displayName: true } },
  occurrence: {
    select: {
      childId: true,
      child: { select: { name: true } },
      template: { select: { title: true } },
    },
  },
} as const satisfies Prisma.ApprovalSelect;

export function toApprovalResponse(
  row: Prisma.ApprovalGetPayload<{ select: typeof approvalSelect }>,
): ApprovalResponse {
  return {
    id: row.id,
    occurrenceId: row.occurrenceId,
    decision: row.decision,
    note: row.note,
    guardianName: row.guardian.displayName,
    childId: row.occurrence.childId,
    childName: row.occurrence.child.name,
    taskTitle: row.occurrence.template.title,
    createdAt: row.createdAt.toISOString(),
  };
}
