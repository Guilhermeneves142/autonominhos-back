import { z } from 'zod';
import { uuidSchema } from './schemas.js';

/**
 * Cursor pagination (ADR-0019). The cursor is the id of the page's last item:
 * ids are uuid v7, which grow over time, so `id < cursor` with `ORDER BY id DESC`
 * means "older than this one". No COUNT(*), and inserts do not shift pages.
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

/** Receives `limit + 1` rows: the extra one says whether there is a next page. */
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

/** Paginated response: `{ items, nextCursor }`. `id` becomes the component name in OpenAPI. */
export function pageSchema<T extends z.ZodType>(item: T, id: string) {
  return z
    .object({ items: z.array(item), nextCursor: uuidSchema.nullable() })
    .meta({ id });
}

/** Unpaginated list (bounded by nature: children, skills): `{ items }`. */
export function listSchema<T extends z.ZodType>(item: T, id: string) {
  return z.object({ items: z.array(item) }).meta({ id });
}
