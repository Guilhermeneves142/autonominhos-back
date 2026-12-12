import { z } from 'zod';
import { listSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

// Saída: NUNCA devolva a linha do Prisma. Schema Zod (vira o tipo do front) + select + mapper.

// TODO(modulo): campos reais, com os nomes do @app/domain.
export const __recurso__ResponseSchema = z
  .object({
    id: uuidSchema,
    title: z.string(),
    createdAt: instantSchema,
  })
  .meta({ id: '__Recurso__' });
export type __Recurso__Response = z.infer<typeof __recurso__ResponseSchema>;

export const __recurso__ListSchema = listSchema(__recurso__ResponseSchema, 'ListaDe__Nome__');

export const __recurso__Select = {
  id: true,
  title: true,
  createdAt: true,
} as const satisfies Prisma.__Modelo__Select;
type Row = Prisma.__Modelo__GetPayload<{ select: typeof __recurso__Select }>;

export function to__Recurso__Response(row: Row): __Recurso__Response {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
  };
}
