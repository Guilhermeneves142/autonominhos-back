import { z } from 'zod';
import {
  atLeastOneField,
  iconSchema,
  uuidSchema,
} from '../common/http/schemas.js';
import { pageQuerySchema } from '../common/http/pagination.js';

const titleSchema = z
  .string()
  .trim()
  .min(1, 'Dê um nome para a experiência')
  .max(80);
const descriptionSchema = z.string().trim().max(200).nullable();

const experienceFields = z.object({
  title: titleSchema,
  icon: iconSchema,
  description: descriptionSchema,
  /** Custo em pontos: o que está na loja sempre custa algo (P04). */
  cost: z.number().int().min(1, 'Defina um custo maior que zero').max(100_000),
});

export const createExperienceSchema = experienceFields
  .extend({ description: descriptionSchema.optional() })
  .meta({ id: 'CreateExperience' });
export type CreateExperienceInput = z.infer<typeof createExperienceSchema>;

/** Definir `cost` numa sugestão da criança libera a experiência na loja. */
export const updateExperienceSchema = atLeastOneField(experienceFields).meta({
  id: 'UpdateExperience',
});
export type UpdateExperienceInput = z.infer<typeof updateExperienceSchema>;

export const suggestExperienceSchema = z
  .object({ title: titleSchema, icon: iconSchema })
  .meta({ id: 'SuggestExperience' });
export type SuggestExperienceInput = z.infer<typeof suggestExperienceSchema>;

export const redeemSchema = z
  .object({ experienceId: uuidSchema })
  .meta({ id: 'RedeemExperience' });
export type RedeemInput = z.infer<typeof redeemSchema>;

export const listRedemptionsQuerySchema = pageQuerySchema.extend({
  childId: uuidSchema.optional(),
  status: z.enum(['pending', 'fulfilled']).optional(),
});
export type ListRedemptionsQuery = z.infer<typeof listRedemptionsQuerySchema>;
