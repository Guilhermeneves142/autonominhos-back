import { Test } from '@nestjs/testing';
import type { ChildUser, GuardianUser } from '../auth/auth.types.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { LedgerService } from '../points/ledger.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OccurrencesService } from './occurrences.service.js';

const guardian: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const child: ChildUser = {
  role: 'child',
  id: 'c1',
  childId: 'c1',
  familyId: 'f1',
  name: 'Lia',
  pairingId: 'p1',
};

/** 15:00 in São Paulo, Wednesday 09/12/2026. */
const NOW = '2026-12-09T18:00:00Z';

function occurrence(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    familyId: 'f1',
    childId: 'c1',
    templateId: 't1',
    date: new Date('2026-12-09T00:00:00Z'),
    status: 'in_progress',
    startedAt: null,
    family: { timezone: 'America/Sao_Paulo' },
    template: {
      confirmationLevel: 'auto',
      points: 10,
      choiceGroupId: null,
      steps: [{ id: 's1', label: 'Pegar' }],
    },
    ...overrides,
  };
}

describe('OccurrencesService', () => {
  let service: OccurrencesService;
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    $queryRaw: ReturnType<typeof vi.fn>;
    taskOccurrence: {
      findFirst: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
  };
  let ledger: { credit: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'c1' }]),
      taskOccurrence: {
        findFirst: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    ledger = { credit: vi.fn().mockResolvedValue({ created: true }) };
    const moduleRef = await Test.createTestingModule({
      providers: [
        OccurrencesService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    }).compile();
    service = moduleRef.get(OccurrencesService);
    // `get` re-reads from the database at the end: out of scope for this test.
    vi.spyOn(service, 'get').mockResolvedValue({} as never);
  });

  it('finishing an `auto` task completes it and credits the points once (refId = occurrence)', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(occurrence());
    await service.act(child, 'o1', 'finish', { completedSteps: ['s1'] });

    expect(prisma.taskOccurrence.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', familyId: 'f1', status: 'in_progress' },
      data: expect.objectContaining({
        status: 'completed',
        completedSteps: ['s1'],
        completedAt: new Date(NOW),
      }),
    });
    expect(ledger.credit).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        amount: 10,
        reason: 'task',
        refId: 'o1',
        actorKind: 'child',
        actorId: 'c1',
      }),
    );
  });

  it('finishing a photo task goes to the queue and credits nothing', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({
        template: {
          confirmationLevel: 'photo',
          points: 10,
          choiceGroupId: null,
          steps: [],
        },
      }),
    );
    await service.act(child, 'o1', 'finish', {
      evidencePath: 'fotos/cama.jpg',
    });
    expect(prisma.taskOccurrence.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'submitted',
          evidencePath: 'fotos/cama.jpg',
        }),
      }),
    );
    expect(ledger.credit).not.toHaveBeenCalled();
  });

  it('repeating the action (double tap) writes nothing', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({ status: 'completed' }),
    );
    await service.act(child, 'o1', 'finish');
    expect(prisma.taskOccurrence.updateMany).not.toHaveBeenCalled();
    expect(ledger.credit).not.toHaveBeenCalled();
  });

  it('a transition that does not exist = 409 INVALID_TRANSITION', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({ status: 'scheduled' }),
    );
    await expect(service.act(child, 'o1', 'finish')).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });
  });

  it('starting a task from another day = 422 NOT_TODAY', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({
        status: 'scheduled',
        date: new Date('2026-12-10T00:00:00Z'),
      }),
    );
    await expect(service.act(child, 'o1', 'start')).rejects.toMatchObject({
      code: 'NOT_TODAY',
    });
  });

  it('a step that does not belong to the task = 422', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(occurrence());
    await expect(
      service.act(child, 'o1', 'finish', { completedSteps: ['x'] }),
    ).rejects.toMatchObject({
      code: 'BUSINESS_RULE',
    });
  });

  it("a child only fetches their own occurrences; a guardian, the family's", async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(null);
    await expect(service.act(child, 'o1', 'start')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(prisma.taskOccurrence.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'o1', familyId: 'f1', childId: 'c1' },
      }),
    );
    await expect(service.act(guardian, 'o1', 'start')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(prisma.taskOccurrence.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'o1', familyId: 'f1' } }),
    );
  });

  it("a child cannot open another child's agenda (404, without querying the database)", async () => {
    await expect(service.agenda(child, 'c2', {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
