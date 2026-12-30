import type { ChildUser } from '../auth/auth.types.js';
import type { Tx } from '../common/db/tx.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { CompletionService } from './completion.service.js';
import type { LedgerService } from './ledger.service.js';

const lia: ChildUser = {
  role: 'child',
  id: 'c1',
  childId: 'c1',
  familyId: 'f1',
  name: 'Lia',
  pairingId: 'p1',
};
const occurrence = {
  id: 'o1',
  familyId: 'f1',
  childId: 'c1',
  childName: 'Lia',
  points: 10,
  skill: { id: 'sk1', name: 'Organização' },
};

function setup(xp: number) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'c1' }]),
    taskOccurrence: { count: vi.fn().mockResolvedValue(xp) },
  } as unknown as Tx;
  const ledger = { credit: vi.fn() };
  const notifications = { notify: vi.fn() };
  const service = new CompletionService(
    ledger as unknown as LedgerService,
    notifications as unknown as NotificationsService,
  );
  return { tx, ledger, notifications, service };
}

describe('CompletionService', () => {
  it('credita os pontos com a ocorrência como refId (R4)', async () => {
    const { tx, ledger, notifications, service } = setup(3);
    await service.complete(tx, lia, occurrence);
    expect(ledger.credit).toHaveBeenCalledWith(tx, {
      familyId: 'f1',
      childId: 'c1',
      amount: 10,
      reason: 'task',
      refId: 'o1',
      actorKind: 'child',
      actorId: 'c1',
    });
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('ao chegar no limiar, avisa que subiu de nível', async () => {
    const { tx, notifications, service } = setup(5);
    await service.complete(tx, lia, occurrence);
    expect(notifications.notify).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        kind: 'achievement',
        title: 'Lia subiu de nível',
        body: 'Organização: agora é "Praticando".',
        dedupeKey: 'level:c1:sk1:1',
      }),
    );
  });

  it('em "Consigo sozinho", sugere mais autonomia (R10)', async () => {
    const { tx, notifications, service } = setup(15);
    await service.complete(tx, lia, occurrence);
    expect(notifications.notify.mock.calls[0][1].body).toContain(
      'Confio em você',
    );
  });
});
