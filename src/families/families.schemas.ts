import { z } from 'zod';
import {
  atLeastOneField,
  iconSchema,
  timezoneSchema,
} from '../common/http/schemas.js';

export const createChildSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome').max(60),
    /** Fixed limits (not "current year") so openapi.json does not change every year. */
    birthYear: z
      .number()
      .int()
      .min(1990)
      .max(2100)
      .refine(
        (year) => year <= new Date().getFullYear(),
        'O ano de nascimento não pode estar no futuro',
      ),
    /** School grade, free text ("3º ano"). */
    grade: z.string().trim().min(1).max(40),
    /** Name of the avatar's Lucide icon (IconName in the front end). */
    avatar: iconSchema,
    /** Identification color, one of the childColors in @app/tokens. */
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor no formato #rrggbb'),
  })
  .meta({ id: 'CreateChild' });
export type CreateChildInput = z.infer<typeof createChildSchema>;

export const updateChildSchema = atLeastOneField(createChildSchema).meta({
  id: 'UpdateChild',
});
export type UpdateChildInput = z.infer<typeof updateChildSchema>;

export const updateFamilySchema = atLeastOneField(
  z.object({
    name: z.string().trim().min(1, 'Informe o nome da família').max(80),
    /** IANA time zone: defines "today" for tasks. */
    timezone: timezoneSchema,
  }),
).meta({ id: 'UpdateFamily' });
export type UpdateFamilyInput = z.infer<typeof updateFamilySchema>;
