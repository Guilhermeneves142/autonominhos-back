import { cursorWhere, pageQuerySchema, toPage } from './pagination.js';

describe('cursor pagination', () => {
  const rows = [{ id: 'c' }, { id: 'b' }, { id: 'a' }];

  it("with an extra row, returns the cursor of the page's last item", () => {
    expect(toPage(rows, 2, (r) => r.id)).toEqual({
      items: ['c', 'b'],
      nextCursor: 'b',
    });
  });

  it('without an extra row, nextCursor is null', () => {
    expect(toPage(rows, 3, (r) => r.id)).toEqual({
      items: ['c', 'b', 'a'],
      nextCursor: null,
    });
  });

  it('cursorWhere only filters when there is a cursor', () => {
    expect(cursorWhere({})).toEqual({});
    expect(cursorWhere({ cursor: 'x' })).toEqual({ id: { lt: 'x' } });
  });

  it('limit defaults to 20 with a maximum of 100', () => {
    expect(pageQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(pageQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(pageQuerySchema.parse({ limit: '5' }).limit).toBe(5);
  });
});
