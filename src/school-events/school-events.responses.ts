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
    /** Tarefa do plano de estudo, enquanto ele estiver valendo. */
    studyTaskId: uuidSchema.nullable(),
  })
  .meta({ id: 'SchoolEvent' });
export type SchoolEventResponse = z.infer<typeof schoolEventResponseSchema>;

export const schoolEventListSchema = listSchema(
  schoolEventResponseSchema,
  'SchoolEventList',
);

export const syncResultSchema = z
  .object({
    created: z.number().int(),
    /** A escola mudou data, horário ou detalhes. */
    updated: z.number().int(),
    /** A escola cancelou: saíram da agenda. */
    cancelled: z.number().int(),
  })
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
  studyTask: { select: { id: true, archivedAt: true } },
} as const satisfies Prisma.SchoolEventSelect;
type Row = Prisma.SchoolEventGetPayload<{ select: typeof schoolEventSelect }>;

export function toSchoolEventResponse(row: Row): SchoolEventResponse {
  const { studyTask, ...fields } = row;
  return {
    ...fields,
    date: fromDbDate(row.date),
    studyTaskId: studyTask && !studyTask.archivedAt ? studyTask.id : null,
  };
}
