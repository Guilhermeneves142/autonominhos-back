import { Test } from '@nestjs/testing';
import type { ChildUser, GuardianUser } from '../auth/auth.types.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CompletionService } from '../points/completion.service.js';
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

/** 15:00 em São Paulo, quarta 09/12/2026. */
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
    child: { name: 'Lia' },
    template: {
      confirmationLevel: 'auto',
      points: 10,
      choiceGroupId: null,
      steps: [{ id: 's1', label: 'Pegar' }],
      skill: { id: 'sk1', name: 'Cuidar de mim' },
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
  let completion: { complete: ReturnType<typeof vi.fn> };
  let notifications: { notify: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'c1' }]),
      taskOccurrence: {
        findFirst: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    completion = { complete: vi.fn() };
    notifications = { notify: vi.fn() };
    const moduleRef = await Test.createTestingModule({
      providers: [
        OccurrencesService,
        { provide: PrismaService, useValue: prisma },
        { provide: CompletionService, useValue: completion },
        { provide: NotificationsService, useValue: notifications },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    }).compile();
    service = moduleRef.get(OccurrencesService);
    // `get` relê do banco no fim: fora do escopo deste teste.
    vi.spyOn(service, 'get').mockResolvedValue({} as never);
  });

  it('terminar tarefa `auto` conclui e chama a conclusão (pontos e nível)', async () => {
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
    expect(completion.complete).toHaveBeenCalledWith(prisma, child, {
      id: 'o1',
      familyId: 'f1',
      childId: 'c1',
      childName: 'Lia',
      points: 10,
      skill: { id: 'sk1', name: 'Cuidar de mim' },
    });
  });

  it('terminar tarefa com foto vai para a fila e não credita', async () => {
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
    expect(completion.complete).not.toHaveBeenCalled();
    expect(notifications.notify).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ kind: 'submitted', refId: 'o1' }),
    );
  });

  it('repetir a ação (duplo toque) não grava nada', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({ status: 'completed' }),
    );
    await service.act(child, 'o1', 'finish');
    expect(prisma.taskOccurrence.updateMany).not.toHaveBeenCalled();
    expect(completion.complete).not.toHaveBeenCalled();
  });

  it('transição que não existe = 409 INVALID_TRANSITION', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({ status: 'scheduled' }),
    );
    await expect(service.act(child, 'o1', 'finish')).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });
  });

  it('iniciar tarefa de outro dia = 422 NOT_TODAY', async () => {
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

  it('etapa que não é da tarefa = 422', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(occurrence());
    await expect(
      service.act(child, 'o1', 'finish', { completedSteps: ['x'] }),
    ).rejects.toMatchObject({
      code: 'BUSINESS_RULE',
    });
  });

  it('a criança só busca as próprias ocorrências; o responsável, as da família', async () => {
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

  it('a criança não abre a agenda de outra criança (404, sem consultar o banco)', async () => {
    await expect(service.agenda(child, 'c2', {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
