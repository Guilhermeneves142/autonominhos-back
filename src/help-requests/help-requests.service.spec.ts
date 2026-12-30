import type { ChildUser, GuardianUser } from '../auth/auth.types.js';
import { FixedClock } from '../common/time/clock.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HelpRequestsService } from './help-requests.service.js';

const NOW = new Date('2026-12-09T15:00:00Z');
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
const request = {
  id: 'h1',
  occurrenceId: 'o1',
  childId: 'c1',
  createdAt: NOW,
  acknowledgedAt: null,
  acknowledgedBy: null,
  occurrence: { template: { title: 'Lição' } },
  child: { name: 'Lia' },
};

describe('HelpRequestsService', () => {
  let prisma: Record<string, any>;
  let notifications: { notify: ReturnType<typeof vi.fn> };
  let service: HelpRequestsService;
  const occurrence = (status: string) => ({
    familyId: 'f1',
    childId: 'c1',
    status,
    child: { name: 'Lia' },
    template: { title: 'Lição' },
  });

  beforeEach(() => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'c1' }]),
      taskOccurrence: {
        findFirst: vi.fn().mockResolvedValue(occurrence('in_progress')),
      },
      helpRequest: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(request),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      auditEntry: { create: vi.fn() },
    };
    notifications = { notify: vi.fn() };
    service = new HelpRequestsService(
      prisma as unknown as PrismaService,
      new FixedClock(NOW.toISOString()),
      notifications as unknown as NotificationsService,
    );
  });

  it('pedir ajuda registra e avisa os responsáveis, só na ocorrência da criança', async () => {
    await service.ask(lia, 'o1');
    expect(prisma.taskOccurrence.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'o1', familyId: 'f1', childId: 'c1' },
      }),
    );
    expect(notifications.notify).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ kind: 'help', title: 'Lia pediu ajuda' }),
    );
  });

  it('pedir de novo enquanto ninguém respondeu não avisa outra vez', async () => {
    prisma.helpRequest.findFirst.mockResolvedValue(request);
    await service.ask(lia, 'o1');
    expect(prisma.helpRequest.create).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('tarefa já concluída = 409', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(occurrence('completed'));
    await expect(service.ask(lia, 'o1')).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });
  });

  it('"estou indo" entra no histórico uma vez só', async () => {
    prisma.helpRequest.findFirst.mockResolvedValue(request);
    await service.acknowledge(ana, 'h1');
    expect(prisma.auditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        guardianId: 'g1',
        summary: 'Respondeu ao pedido de ajuda de Lia em "Lição"',
      }),
    });
    prisma.helpRequest.updateMany.mockResolvedValue({ count: 0 });
    await service.acknowledge(ana, 'h1');
    expect(prisma.auditEntry.create).toHaveBeenCalledTimes(1);
  });
});
