import { z } from 'zod';

export const idSchema = z.uuid();

const currentYear = new Date().getFullYear();

export const createChildSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(60),
  birthYear: z.number().int().min(currentYear - 25).max(currentYear),
  /** Série escolar, texto livre ("3º ano"). */
  grade: z.string().trim().min(1).max(40),
  /** Nome do ícone Lucide do avatar (IconName no front). */
  avatar: z.string().trim().min(1).max(40),
  /** Cor de identificação, um dos childColors de @app/tokens. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor no formato #rrggbb'),
});
export type CreateChildInput = z.infer<typeof createChildSchema>;

export const updateChildSchema = createChildSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Envie ao menos um campo para alterar' },
);
export type UpdateChildInput = z.infer<typeof updateChildSchema>;
