import { cursorWhere, pageQuerySchema, toPage } from './pagination.js';

describe('paginação por cursor', () => {
  const rows = [{ id: 'c' }, { id: 'b' }, { id: 'a' }];

  it('com uma linha a mais, devolve o cursor do último item da página', () => {
    expect(toPage(rows, 2, (r) => r.id)).toEqual({
      items: ['c', 'b'],
      nextCursor: 'b',
    });
  });

  it('sem sobra, nextCursor é null', () => {
    expect(toPage(rows, 3, (r) => r.id)).toEqual({
      items: ['c', 'b', 'a'],
      nextCursor: null,
    });
  });

  it('cursorWhere só filtra quando há cursor', () => {
    expect(cursorWhere({})).toEqual({});
    expect(cursorWhere({ cursor: 'x' })).toEqual({ id: { lt: 'x' } });
  });

  it('limit tem padrão 20 e máximo 100', () => {
    expect(pageQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(pageQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(pageQuerySchema.parse({ limit: '5' }).limit).toBe(5);
  });
});
