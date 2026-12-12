import { z } from 'zod';
import {
  civilDateSchema,
  instantSchema,
  timeSchema,
  uuidSchema,
} from '../common/http/schemas.js';
import { listSchema } from '../common/http/pagination.js';
import { fromDbDate } from '../common/time/civil-date.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  categorySchema,
  confirmationLevelSchema,
  periodSchema,
} from './tasks.schemas.js';

export const taskStatusSchema = z.enum([
  'scheduled',
  'in_progress',
  'paused',
  'submitted',
  'try_again',
  'completed',
  'missed',
]);

export const stepSchema = z
  .object({ id: z.string(), label: z.string(), icon: z.string().optional() })
  .meta({ id: 'Step' });
export type Step = z.infer<typeof stepSchema>;

/** Task template: mirrors `TaskTemplate` from @app/domain. */
export const templateResponseSchema = z
  .object({
    id: uuidSchema,
    title: z.string(),
    icon: z.string(),
    category: categorySchema,
    steps: z.array(stepSchema),
    weekdays: z.array(z.number().int()),
    period: periodSchema,
    time: timeSchema,
    estimatedMinutes: z.number().int(),
    confirmationLevel: confirmationLevelSchema,
    points: z.number().int(),
    skillId: uuidSchema,
    childIds: z.array(uuidSchema),
    choiceGroupId: uuidSchema.nullable(),
    archived: z.boolean(),
    createdAt: instantSchema,
    updatedAt: instantSchema,
  })
  .meta({ id: 'Task' });
export type TemplateResponse = z.infer<typeof templateResponseSchema>;
export const templateListSchema = listSchema(
  templateResponseSchema,
  'TaskList',
);

export const choiceGroupResponseSchema = z
  .object({
    id: uuidSchema,
    title: z.string(),
    templateIds: z.array(uuidSchema),
  })
  .meta({ id: 'ChoiceGroup' });
export type ChoiceGroupResponse = z.infer<typeof choiceGroupResponseSchema>;
export const choiceGroupListSchema = listSchema(
  choiceGroupResponseSchema,
  'ChoiceGroupList',
);

/** What the child's screen needs from the template, together with the occurrence. */
export const occurrenceTaskSchema = templateResponseSchema
  .pick({
    title: true,
    icon: true,
    category: true,
    steps: true,
    period: true,
    time: true,
    estimatedMinutes: true,
    confirmationLevel: true,
    points: true,
    skillId: true,
    choiceGroupId: true,
  })
  .meta({ id: 'OccurrenceTask' });

/** Occurrence: mirrors `TaskOccurrence` from @app/domain, with the template summary in `task`. */
export const occurrenceResponseSchema = z
  .object({
    id: uuidSchema,
    templateId: uuidSchema,
    childId: uuidSchema,
    date: civilDateSchema,
    status: taskStatusSchema,
    completedSteps: z.array(z.string()),
    order: z.number().int().nullable(),
    evidencePath: z.string().nullable(),
    /** The guardian's note when sending it back. */
    note: z.string().nullable(),
    startedAt: instantSchema.nullable(),
    submittedAt: instantSchema.nullable(),
    completedAt: instantSchema.nullable(),
    task: occurrenceTaskSchema,
  })
  .meta({ id: 'Occurrence' });
export type OccurrenceResponse = z.infer<typeof occurrenceResponseSchema>;

export const agendaResponseSchema = z
  .object({
    /** Today in the family's time zone. */
    today: civilDateSchema,
    timezone: z.string(),
    /** Sorted by day, period, chosen order and time. */
    items: z.array(occurrenceResponseSchema),
  })
  .meta({ id: 'Agenda' });
export type AgendaResponse = z.infer<typeof agendaResponseSchema>;

// ---------- selects + mappers ----------

export const templateSelect = {
  id: true,
  title: true,
  icon: true,
  category: true,
  steps: true,
  weekdays: true,
  period: true,
  time: true,
  estimatedMinutes: true,
  confirmationLevel: true,
  points: true,
  skillId: true,
  choiceGroupId: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  assignments: { select: { childId: true }, orderBy: { createdAt: 'asc' } },
} as const satisfies Prisma.TaskTemplateSelect;
type TemplateRow = Prisma.TaskTemplateGetPayload<{
  select: typeof templateSelect;
}>;

export function toTemplateResponse(row: TemplateRow): TemplateResponse {
  return {
    id: row.id,
    title: row.title,
    icon: row.icon,
    category: row.category,
    steps: parseSteps(row.steps),
    weekdays: [...row.weekdays].sort((a, b) => a - b),
    period: row.period,
    time: row.time,
    estimatedMinutes: row.estimatedMinutes,
    confirmationLevel: row.confirmationLevel,
    points: row.points,
    skillId: row.skillId,
    childIds: row.assignments.map((a) => a.childId),
    choiceGroupId: row.choiceGroupId,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const occurrenceSelect = {
  id: true,
  templateId: true,
  childId: true,
  date: true,
  status: true,
  completedSteps: true,
  order: true,
  evidencePath: true,
  note: true,
  startedAt: true,
  submittedAt: true,
  completedAt: true,
  template: {
    select: {
      title: true,
      icon: true,
      category: true,
      steps: true,
      period: true,
      time: true,
      estimatedMinutes: true,
      confirmationLevel: true,
      points: true,
      skillId: true,
      choiceGroupId: true,
    },
  },
} as const satisfies Prisma.TaskOccurrenceSelect;
export type OccurrenceRow = Prisma.TaskOccurrenceGetPayload<{
  select: typeof occurrenceSelect;
}>;

export function toOccurrenceResponse(row: OccurrenceRow): OccurrenceResponse {
  return {
    id: row.id,
    templateId: row.templateId,
    childId: row.childId,
    date: fromDbDate(row.date),
    status: row.status,
    completedSteps: row.completedSteps,
    order: row.order,
    evidencePath: row.evidencePath,
    note: row.note,
    startedAt: row.startedAt?.toISOString() ?? null,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    task: { ...row.template, steps: parseSteps(row.template.steps) },
  };
}

/** `steps` is JSON in the database: read it carefully (anything that is not a valid step is ignored). */
export function parseSteps(value: Prisma.JsonValue): Step[] {
  const parsed = z.array(stepSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
}

const PERIOD_ORDER = { morning: 0, afternoon: 1, evening: 2 } as const;

/** Timeline order (same as buildTimeline in @app/domain). */
export function compareOccurrences(
  a: OccurrenceResponse,
  b: OccurrenceResponse,
): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  const period = PERIOD_ORDER[a.task.period] - PERIOD_ORDER[b.task.period];
  if (period !== 0) return period;
  if (a.order !== null && b.order !== null && a.order !== b.order)
    return a.order - b.order;
  return a.task.time.localeCompare(b.task.time) || a.id.localeCompare(b.id);
}
