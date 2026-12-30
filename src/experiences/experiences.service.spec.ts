import type { ChildUser, GuardianUser } from '../auth/auth.types.js';
import { FixedClock } from '../common/time/clock.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { LedgerService } from '../points/ledger.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ExperiencesService } from './experiences.service.js';
import { RedemptionsService } from './redemptions.service.js';

const NOW = '2026-12-09T15:00:00Z';
const lia: ChildUser = {
  role: 'child',
  id: 'c1',
  childId: 'c1',
  familyId: 'f1',
  name: 'Lia',
  pairingId: 'p1',
};
const ana: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const redemption = {
  id: 'k1',
  familyId: 'f1',
  childId: 'c1',
  experienceId: 'e1',
  experience: { title: 'Cinema', icon: 'Clapperboard' },
  cost: 30,
  status: 'pending',
  createdAt: new Date(NOW),
  fulfilledAt: null,
};

let prisma: Record<string, any>;
let notifications: { notify: ReturnType<typeof vi.fn> };
beforeEach(() => {
  prisma = {
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'c1' }]),
    child: { findFirst: vi.fn().mockResolvedValue({ id: 'c1', name: 'Lia' }) },
    experience: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ id: 'e1', title: 'Cinema', cost: 30 }),
      update: vi.fn().mockResolvedValue({ id: 'e1', title: 'Cinema' }),
    },
    redemption: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(redemption),
    },
    auditEntry: { create: vi.fn() },
  };
  notifications = { notify: vi.fn() };
});

describe('RedemptionsService', () => {
  let ledger: { debit: ReturnType<typeof vi.fn> };
  let service: RedemptionsService;
  const redeem = (experienceId = 'e1') =>
    service.redeem(lia, 'c1', 'k1', { experienceId });

  beforeEach(() => {
    ledger = { debit: vi.fn() };
    service = new RedemptionsService(
      prisma as unknown as PrismaService,
      new FixedClock(NOW),
      ledger as unknown as LedgerService,
      notifications as unknown as NotificationsService,
    );
  });

  it('debita o custo com a chave como refId e avisa a família', async () => {
    await redeem();
    expect(ledger.debit).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        amount: 30,
        reason: 'redemption',
        refId: 'k1',
      }),
    );
    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });

  it('a mesma chave devolve a primeira troca, sem debitar de novo', async () => {
    prisma.redemption.findUnique.mockResolvedValue(redemption);
    expect(await redeem()).toMatchObject({ id: 'k1', cost: 30 });
    expect(ledger.debit).not.toHaveBeenCalled();
  });

  it('a mesma chave para outra experiência = 409', async () => {
    prisma.redemption.findUnique.mockResolvedValue(redemption);
    await expect(redeem('e2')).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('experiência fora da loja = 422, sem gastar pontos', async () => {
    prisma.experience.findFirst.mockResolvedValue(null);
    await expect(redeem()).rejects.toMatchObject({ code: 'INVALID_REFERENCE' });
    expect(ledger.debit).not.toHaveBeenCalled();
  });
});

describe('ExperiencesService', () => {
  let service: ExperiencesService;
  beforeEach(() => {
    service = new ExperiencesService(
      prisma as unknown as PrismaService,
      new FixedClock(NOW),
      notifications as unknown as NotificationsService,
    );
  });

  it('definir o custo de uma sugestão libera a ideia; mudar só o nome, não', async () => {
    prisma.experience.findFirst.mockResolvedValue({ status: 'suggested' });
    await service.update(ana, 'e1', { cost: 120 });
    await service.update(ana, 'e1', { title: 'Cinema' });
    const [accepted, renamed] = prisma.experience.update.mock.calls;
    expect(accepted[0].data).toEqual({ cost: 120, status: 'active' });
    expect(renamed[0].data).toEqual({ title: 'Cinema' });
  });

  it('experiência de outra família = 404 (o escopo vai no where)', async () => {
    prisma.experience.findFirst.mockResolvedValue(null);
    await expect(service.archive(ana, 'e9')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(prisma.experience.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'e9', familyId: 'f1' } }),
    );
  });
});
