import type { GuardianUser } from '../auth/auth.types.js';
import { FixedClock } from '../common/time/clock.js';
import type { CompletionService } from '../points/completion.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ApprovalsService } from './approvals.service.js';

const ana: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};

function row(status: string) {
  return {
    id: 'o1',
    familyId: 'f1',
    childId: 'c1',
    status,
    child: { name: 'Lia' },
    template: {
      title: 'Arrumar a cama',
      points: 10,
      confirmationLevel: 'photo',
      skill: { id: 'sk1', name: 'Ajudar em casa' },
    },
  };
}

describe('ApprovalsService', () => {
  let prisma: Record<string, any>;
  let completion: { complete: ReturnType<typeof vi.fn> };
  let service: ApprovalsService;

  beforeEach(() => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      taskOccurrence: {
        findFirst: vi.fn().mockResolvedValue(row('submitted')),
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      approval: { create: vi.fn() },
      auditEntry: { create: vi.fn() },
    };
    completion = { complete: vi.fn() };
    service = new ApprovalsService(
      prisma as unknown as PrismaService,
      new FixedClock('2026-12-09T15:00:00Z'),
      completion as unknown as CompletionService,
    );
  });

  it('aprovar conclui, registra quem aprovou e credita', async () => {
    await service.approve(ana, { occurrenceIds: ['o1'] });
    expect(prisma.taskOccurrence.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', familyId: 'f1', status: 'submitted' },
      data: expect.objectContaining({ status: 'completed' }),
    });
    expect(prisma.approval.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ guardianId: 'g1', decision: 'approved' }),
    });
    expect(completion.complete).toHaveBeenCalledTimes(1);
    expect(prisma.auditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        summary: 'Aprovou "Arrumar a cama" (Lia)',
      }),
    });
  });

  it('já aprovada = nada de novo (R4)', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(row('completed'));
    await service.approve(ana, { occurrenceIds: ['o1'] });
    expect(prisma.approval.create).not.toHaveBeenCalled();
    expect(completion.complete).not.toHaveBeenCalled();
    expect(prisma.auditEntry.create).not.toHaveBeenCalled();
  });

  it('se outro responsável aprovou no meio do caminho, não credita de novo', async () => {
    prisma.taskOccurrence.findFirst
      .mockResolvedValueOnce(row('submitted'))
      .mockResolvedValueOnce(row('completed'));
    prisma.taskOccurrence.updateMany.mockResolvedValue({ count: 0 });
    await service.approve(ana, { occurrenceIds: ['o1'] });
    expect(completion.complete).not.toHaveBeenCalled();
  });

  it('tarefa que ainda não foi enviada = 409', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(row('in_progress'));
    await expect(
      service.approve(ana, { occurrenceIds: ['o1'] }),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it('outra família = 404 (o escopo vai no where)', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(null);
    await expect(
      service.sendBack(ana, 'o9', { note: 'Quase lá!' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(prisma.taskOccurrence.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o9', familyId: 'f1' } }),
    );
  });
});
