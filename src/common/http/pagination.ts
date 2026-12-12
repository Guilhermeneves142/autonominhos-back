import { z } from 'zod';
import { uuidSchema } from './schemas.js';

/**
 * Paginação por cursor (ADR-0019). O cursor é o id do último item da página:
 * ids são uuid v7, que crescem com o tempo, então `id < cursor` com `ORDER BY id DESC`
 * é "mais antigos que este". Sem COUNT(*), e inserções não deslocam páginas.
 *
 *   @Get() list(@Query({ schema: pageQuerySchema }) page: PageQuery) {...}
 *
 *   const rows = await prisma.x.findMany({
 *     where: { familyId, ...cursorWhere(page) },
 *     orderBy: { id: 'desc' },
 *     take: page.limit + 1,
 *   });
 *   return toPage(rows, page.limit, toXResponse);
 */
export const pageQuerySchema = z.object({
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export function cursorWhere(page: Pick<PageQuery, 'cursor'>): {
  id?: { lt: string };
} {
  return page.cursor ? { id: { lt: page.cursor } } : {};
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Recebe `limit + 1` linhas: a sobra diz se há próxima página. */
export function toPage<R extends { id: string }, T>(
  rows: R[],
  limit: number,
  map: (row: R) => T,
): Page<T> {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  return {
    items: pageRows.map(map),
    nextCursor: hasMore ? pageRows[pageRows.length - 1].id : null,
  };
}

/** Resposta paginada: `{ items, nextCursor }`. `id` vira o nome do componente no OpenAPI. */
export function pageSchema<T extends z.ZodType>(item: T, id: string) {
  return z
    .object({ items: z.array(item), nextCursor: uuidSchema.nullable() })
    .meta({ id });
}

/** Lista sem paginação (limitada por natureza: crianças, habilidades): `{ items }`. */
export function listSchema<T extends z.ZodType>(item: T, id: string) {
  return z.object({ items: z.array(item) }).meta({ id });
}
