import { z } from 'zod';
import {
  atLeastOneField,
  civilDateSchema,
  iconSchema,
  queryBoolean,
  timeSchema,
  uuidSchema,
} from '../common/http/schemas.js';

// Same values as the Prisma enums and @app/domain.
export const periodSchema = z.enum(['morning', 'afternoon', 'evening']);
export const categorySchema = z.enum([
  'self_care',
  'study',
  'home',
  'organization',
  'health',
  'family',
]);
export const confirmationLevelSchema = z.enum(['auto', 'photo', 'guardian']);

export const stepInputSchema = z.object({
  /** Keep the id of steps that already existed (occurrences store which ones were done). */
  id: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1, 'Descreva a etapa').max(80),
  icon: iconSchema.optional(),
});

const templateFields = z.object({
  title: z.string().trim().min(1, 'Dê um nome para a tarefa').max(80),
  icon: iconSchema,
  category: categorySchema,
  /** No steps = a single step (R7). */
  steps: z.array(stepInputSchema).max(12).default([]),
  /** Days of the week (0 = Sunday). */
  weekdays: z
    .array(z.number().int().min(0).max(6))
    .min(1, 'Escolha ao menos um dia')
    .max(7)
    .refine((days) => new Set(days).size === days.length, 'Dia repetido'),
  period: periodSchema,
  time: timeSchema,
  estimatedMinutes: z.number().int().min(1).max(240),
  confirmationLevel: confirmationLevelSchema,
  points: z.number().int().min(0).max(1000),
  skillId: uuidSchema,
  /** Children who do the task. */
  childIds: z
    .array(uuidSchema)
    .min(1, 'Escolha ao menos uma criança')
    .refine((ids) => new Set(ids).size === ids.length, 'Criança repetida'),
  /** "Eu escolho" block (R6); null takes it out of the block. */
  choiceGroupId: uuidSchema.nullable().optional(),
});

export const createTemplateSchema = templateFields.meta({ id: 'CreateTask' });
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export const updateTemplateSchema = atLeastOneField(
  templateFields.omit({ steps: true }).extend({
    steps: z.array(stepInputSchema).max(12),
  }),
).meta({ id: 'UpdateTask' });
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;

export const listTemplatesQuerySchema = z.object({
  childId: uuidSchema.optional(),
  /** true = archived only; default: active only. */
  archived: queryBoolean.optional(),
});
export type ListTemplatesQuery = z.infer<typeof listTemplatesQuerySchema>;

export const choiceGroupInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Dê um nome para o bloco').max(80),
  })
  .meta({ id: 'ChoiceGroupInput' });
export type ChoiceGroupInput = z.infer<typeof choiceGroupInputSchema>;

export const agendaQuerySchema = z
  .object({
    /** First day (default: today in the family's time zone). */
    from: civilDateSchema.optional(),
    /** Last day, inclusive (default: same as `from`). At most 31 days. */
    to: civilDateSchema.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '`from` precisa vir antes de `to`',
    path: ['to'],
  });
export type AgendaQuery = z.infer<typeof agendaQuerySchema>;

export const finishOccurrenceSchema = z
  .object({
    /** Checked steps (ids from `task.steps`). */
    completedSteps: z.array(z.string().min(1).max(40)).max(12).optional(),
    /** Path of the photo already uploaded (`photo` confirmation). */
    evidencePath: z.string().trim().min(1).max(300).optional(),
  })
  .meta({ id: 'FinishOccurrence' });
export type FinishOccurrenceInput = z.infer<typeof finishOccurrenceSchema>;

export const updateOccurrenceSchema = atLeastOneField(
  z.object({
    /** Progress of the guided task. */
    completedSteps: z.array(z.string().min(1).max(40)).max(12),
    /** "I choose the order" (C03) within the period. */
    order: z.number().int().min(0).max(50),
  }),
).meta({ id: 'UpdateOccurrence' });
export type UpdateOccurrenceInput = z.infer<typeof updateOccurrenceSchema>;
