import { z } from 'zod';
import { listSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

// Saída: NUNCA devolva a linha do Prisma. Schema Zod (vira o tipo do front) + select + mapper.

// TODO(modulo): campos reais, com os nomes do @app/domain.
export const __resource__ResponseSchema = z
  .object({
    id: uuidSchema,
    title: z.string(),
    createdAt: instantSchema,
  })
  .meta({ id: '__Resource__' });
export type __Resource__Response = z.infer<typeof __resource__ResponseSchema>;

export const __resource__ListSchema = listSchema(__resource__ResponseSchema, 'ListaDe__Nome__');

export const __resource__Select = {
  id: true,
  title: true,
  createdAt: true,
} as const satisfies Prisma.__Model__Select;
type Row = Prisma.__Model__GetPayload<{ select: typeof __resource__Select }>;

export function to__Resource__Response(row: Row): __Resource__Response {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
  };
}
