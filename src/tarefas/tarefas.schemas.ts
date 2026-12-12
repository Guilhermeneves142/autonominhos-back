import { z } from 'zod';
import {
  atLeastOneField,
  civilDateSchema,
  iconSchema,
  queryBoolean,
  timeSchema,
  uuidSchema,
} from '../common/http/schemas.js';

// Valores iguais aos enums do Prisma e do @app/domain.
export const periodSchema = z.enum(['manha', 'tarde', 'noite']);
export const categorySchema = z.enum([
  'autocuidado',
  'estudo',
  'casa',
  'organizacao',
  'saude',
  'familia',
]);
export const confirmationLevelSchema = z.enum(['auto', 'foto', 'responsavel']);

export const stepInputSchema = z.object({
  /** Mantenha o id das etapas que já existiam (as ocorrências guardam quais foram feitas). */
  id: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1, 'Descreva a etapa').max(80),
  icon: iconSchema.optional(),
});

const templateFields = z.object({
  title: z.string().trim().min(1, 'Dê um nome para a tarefa').max(80),
  icon: iconSchema,
  category: categorySchema,
  /** Sem etapas = uma etapa única (R7). */
  steps: z.array(stepInputSchema).max(12).default([]),
  /** Dias da semana (0 = domingo). */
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
  /** Crianças que fazem a tarefa. */
  childIds: z
    .array(uuidSchema)
    .min(1, 'Escolha ao menos uma criança')
    .refine((ids) => new Set(ids).size === ids.length, 'Criança repetida'),
  /** Bloco "Eu escolho" (R6); null tira do bloco. */
  choiceGroupId: uuidSchema.nullable().optional(),
});

export const createTemplateSchema = templateFields.meta({ id: 'CriarTarefa' });
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

export const updateTemplateSchema = atLeastOneField(
  templateFields.omit({ steps: true }).extend({
    steps: z.array(stepInputSchema).max(12),
  }),
).meta({ id: 'AlterarTarefa' });
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;

export const listTemplatesQuerySchema = z.object({
  childId: uuidSchema.optional(),
  /** true = só arquivadas; padrão: só ativas. */
  archived: queryBoolean.optional(),
});
export type ListTemplatesQuery = z.infer<typeof listTemplatesQuerySchema>;

export const choiceGroupInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Dê um nome para o bloco').max(80),
  })
  .meta({ id: 'BlocoDeEscolhaEntrada' });
export type ChoiceGroupInput = z.infer<typeof choiceGroupInputSchema>;

export const agendaQuerySchema = z
  .object({
    /** Primeiro dia (padrão: hoje no fuso da família). */
    from: civilDateSchema.optional(),
    /** Último dia, inclusive (padrão: igual a `from`). Máximo de 31 dias. */
    to: civilDateSchema.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '`from` precisa vir antes de `to`',
    path: ['to'],
  });
export type AgendaQuery = z.infer<typeof agendaQuerySchema>;

export const finishOccurrenceSchema = z
  .object({
    /** Etapas marcadas (ids de `task.steps`). */
    completedSteps: z.array(z.string().min(1).max(40)).max(12).optional(),
    /** Caminho da foto já enviada (confirmação `foto`). */
    evidencePath: z.string().trim().min(1).max(300).optional(),
  })
  .meta({ id: 'TerminarOcorrencia' });
export type FinishOccurrenceInput = z.infer<typeof finishOccurrenceSchema>;

export const updateOccurrenceSchema = atLeastOneField(
  z.object({
    /** Progresso da Tarefa guiada. */
    completedSteps: z.array(z.string().min(1).max(40)).max(12),
    /** "Eu escolho a ordem" (C03) dentro do período. */
    order: z.number().int().min(0).max(50),
  }),
).meta({ id: 'AlterarOcorrencia' });
export type UpdateOccurrenceInput = z.infer<typeof updateOccurrenceSchema>;
