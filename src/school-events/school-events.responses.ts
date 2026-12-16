import { z } from 'zod';
import { listSchema } from '../common/http/pagination.js';
import {
  civilDateSchema,
  timeSchema,
  uuidSchema,
} from '../common/http/schemas.js';
import { fromDbDate } from '../common/time/civil-date.js';
import type { Prisma } from '../generated/prisma/client.js';
import { schoolEventKindSchema } from './school-events.schemas.js';

/** Espelha `SchoolEvent` do @app/domain. */
export const schoolEventResponseSchema = z
  .object({
    id: uuidSchema,
    childId: uuidSchema,
    kind: schoolEventKindSchema,
    title: z.string(),
    subject: z.string().nullable(),
    date: civilDateSchema,
    time: timeSchema.nullable(),
    source: z.enum(['manual', 'fiap']),
  })
  .meta({ id: 'SchoolEvent' });
export type SchoolEventResponse = z.infer<typeof schoolEventResponseSchema>;

export const schoolEventListSchema = listSchema(
  schoolEventResponseSchema,
  'SchoolEventList',
);

export const syncResultSchema = z
  .object({ created: z.number().int() })
  .meta({ id: 'SchoolEventSync' });
export type SyncResult = z.infer<typeof syncResultSchema>;

export const schoolEventSelect = {
  id: true,
  childId: true,
  kind: true,
  title: true,
  subject: true,
  date: true,
  time: true,
  source: true,
} as const satisfies Prisma.SchoolEventSelect;
type Row = Prisma.SchoolEventGetPayload<{ select: typeof schoolEventSelect }>;

export function toSchoolEventResponse(row: Row): SchoolEventResponse {
  return { ...row, date: fromDbDate(row.date) };
}
