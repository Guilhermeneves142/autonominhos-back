import { z } from 'zod';
import {
  atLeastOneField,
  iconSchema,
  timezoneSchema,
} from '../common/http/schemas.js';

export const createChildSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome').max(60),
    /** Limites fixos (e não "ano atual") para o openapi.json não mudar a cada ano. */
    birthYear: z
      .number()
      .int()
      .min(1990)
      .max(2100)
      .refine(
        (year) => year <= new Date().getFullYear(),
        'O ano de nascimento não pode estar no futuro',
      ),
    /** Série escolar, texto livre ("3º ano"). */
    grade: z.string().trim().min(1).max(40),
    /** Nome do ícone Lucide do avatar (IconName no front). */
    avatar: iconSchema,
    /** Cor de identificação, um dos childColors de @app/tokens. */
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor no formato #rrggbb'),
  })
  .meta({ id: 'CriarCrianca' });
export type CreateChildInput = z.infer<typeof createChildSchema>;

export const updateChildSchema = atLeastOneField(createChildSchema).meta({
  id: 'AlterarCrianca',
});
export type UpdateChildInput = z.infer<typeof updateChildSchema>;

export const updateFamilySchema = atLeastOneField(
  z.object({
    name: z.string().trim().min(1, 'Informe o nome da família').max(80),
    /** Fuso IANA: define "hoje" nas tarefas. */
    timezone: timezoneSchema,
  }),
).meta({ id: 'AlterarFamilia' });
export type UpdateFamilyInput = z.infer<typeof updateFamilySchema>;
