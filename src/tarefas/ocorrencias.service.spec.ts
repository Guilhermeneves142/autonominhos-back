import { Test } from '@nestjs/testing';
import type { ChildUser, GuardianUser } from '../auth/auth.types.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { LedgerService } from '../pontos/ledger.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OcorrenciasService } from './ocorrencias.service.js';

const guardian: GuardianUser = {
  role: 'responsavel',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const child: ChildUser = {
  role: 'crianca',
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
    status: 'em_andamento',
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

describe('OcorrenciasService', () => {
  let service: OcorrenciasService;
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
        OcorrenciasService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
        { provide: Clock, useValue: new FixedClock(NOW) },
      ],
    }).compile();
    service = moduleRef.get(OcorrenciasService);
    // `get` relê do banco no fim: fora do escopo deste teste.
    vi.spyOn(service, 'get').mockResolvedValue({} as never);
  });

  it('terminar tarefa `auto` conclui e credita os pontos uma vez (refId = ocorrência)', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(occurrence());
    await service.act(child, 'o1', 'terminar', { completedSteps: ['s1'] });

    expect(prisma.taskOccurrence.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', familyId: 'f1', status: 'em_andamento' },
      data: expect.objectContaining({
        status: 'concluida',
        completedSteps: ['s1'],
        completedAt: new Date(NOW),
      }),
    });
    expect(ledger.credit).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        amount: 10,
        reason: 'tarefa',
        refId: 'o1',
        actorKind: 'crianca',
        actorId: 'c1',
      }),
    );
  });

  it('terminar tarefa com foto vai para a fila e não credita', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({
        template: {
          confirmationLevel: 'foto',
          points: 10,
          choiceGroupId: null,
          steps: [],
        },
      }),
    );
    await service.act(child, 'o1', 'terminar', {
      evidencePath: 'fotos/cama.jpg',
    });
    expect(prisma.taskOccurrence.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'enviada',
          evidencePath: 'fotos/cama.jpg',
        }),
      }),
    );
    expect(ledger.credit).not.toHaveBeenCalled();
  });

  it('repetir a ação (duplo toque) não grava nada', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({ status: 'concluida' }),
    );
    await service.act(child, 'o1', 'terminar');
    expect(prisma.taskOccurrence.updateMany).not.toHaveBeenCalled();
    expect(ledger.credit).not.toHaveBeenCalled();
  });

  it('transição que não existe = 409 TRANSICAO_INVALIDA', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({ status: 'agendada' }),
    );
    await expect(service.act(child, 'o1', 'terminar')).rejects.toMatchObject({
      code: 'TRANSICAO_INVALIDA',
    });
  });

  it('iniciar tarefa de outro dia = 422 FORA_DO_DIA', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(
      occurrence({
        status: 'agendada',
        date: new Date('2026-12-10T00:00:00Z'),
      }),
    );
    await expect(service.act(child, 'o1', 'iniciar')).rejects.toMatchObject({
      code: 'FORA_DO_DIA',
    });
  });

  it('etapa que não é da tarefa = 422', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(occurrence());
    await expect(
      service.act(child, 'o1', 'terminar', { completedSteps: ['x'] }),
    ).rejects.toMatchObject({
      code: 'REGRA_DE_NEGOCIO',
    });
  });

  it('a criança só busca as ocorrências dela; o responsável, as da família', async () => {
    prisma.taskOccurrence.findFirst.mockResolvedValue(null);
    await expect(service.act(child, 'o1', 'iniciar')).rejects.toMatchObject({
      code: 'NAO_ENCONTRADO',
    });
    expect(prisma.taskOccurrence.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'o1', familyId: 'f1', childId: 'c1' },
      }),
    );
    await expect(service.act(guardian, 'o1', 'iniciar')).rejects.toMatchObject({
      code: 'NAO_ENCONTRADO',
    });
    expect(prisma.taskOccurrence.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: 'o1', familyId: 'f1' } }),
    );
  });

  it('a criança não abre a agenda de outra criança (404, sem consultar o banco)', async () => {
    await expect(service.agenda(child, 'c2', {})).rejects.toMatchObject({
      code: 'NAO_ENCONTRADO',
    });
  });
});
