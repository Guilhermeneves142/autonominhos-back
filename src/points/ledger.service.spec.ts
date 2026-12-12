import { AppError } from '../common/errors/app-error.js';
import type { Tx } from '../common/db/tx.js';
import { LedgerService } from './ledger.service.js';

const base = {
  familyId: 'f1',
  childId: 'c1',
  reason: 'task' as const,
  refId: 'r1',
  actorKind: 'child' as const,
  actorId: 'c1',
};

function fakeTx(
  overrides: {
    count?: number;
    existing?: boolean;
    balance?: number;
    locked?: boolean;
  } = {},
) {
  const tx = {
    pointEntry: {
      createMany: vi.fn().mockResolvedValue({ count: overrides.count ?? 1 }),
      create: vi.fn().mockResolvedValue({}),
      findUnique: vi
        .fn()
        .mockResolvedValue(overrides.existing ? { id: 'e1' } : null),
      aggregate: vi
        .fn()
        .mockResolvedValue({ _sum: { amount: overrides.balance ?? 0 } }),
    },
    $queryRaw: vi
      .fn()
      .mockResolvedValue(overrides.locked === false ? [] : [{ id: 'c1' }]),
  };
  return tx as unknown as Tx & typeof tx;
}

describe('LedgerService', () => {
  const ledger = new LedgerService();

  it('credits only once per refId (R4)', async () => {
    expect(
      await ledger.credit(fakeTx({ count: 1 }), { ...base, amount: 10 }),
    ).toEqual({ created: true });
    expect(
      await ledger.credit(fakeTx({ count: 0 }), { ...base, amount: 10 }),
    ).toEqual({ created: false });
  });

  it('a zero credit writes nothing', async () => {
    const tx = fakeTx();
    expect(await ledger.credit(tx, { ...base, amount: 0 })).toEqual({
      created: false,
    });
    expect(tx.pointEntry.createMany).not.toHaveBeenCalled();
  });

  it('a debit with enough balance writes a negative amount', async () => {
    const tx = fakeTx({ balance: 50 });
    await ledger.debit(tx, { ...base, reason: 'redemption', amount: 30 });
    expect(tx.pointEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: -30 }),
    });
  });

  it('a debit without balance = INSUFFICIENT_BALANCE (R2)', async () => {
    await expect(
      ledger.debit(fakeTx({ balance: 10 }), {
        ...base,
        reason: 'redemption',
        amount: 30,
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
  });

  it('a repeated debit (same refId) does not debit again', async () => {
    const tx = fakeTx({ existing: true, balance: 0 });
    expect(
      await ledger.debit(tx, { ...base, reason: 'redemption', amount: 30 }),
    ).toEqual({ created: false });
    expect(tx.pointEntry.create).not.toHaveBeenCalled();
  });

  it('a child from another family = 404', async () => {
    await expect(
      ledger.debit(fakeTx({ locked: false }), { ...base, amount: 5 }),
    ).rejects.toBeInstanceOf(AppError);
  });
});
