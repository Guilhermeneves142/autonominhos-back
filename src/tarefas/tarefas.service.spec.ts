import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MAX_CHOICES, TarefasService } from './tarefas.service.js';
import type { CreateTemplateInput } from './tarefas.schemas.js';

const user: GuardianUser = {
  role: 'responsavel',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};

const input: CreateTemplateInput = {
  title: 'Arrumar a cama',
  icon: 'BedDouble',
  category: 'casa',
  steps: [{ label: 'Esticar o lençol' }],
  weekdays: [1, 2, 3, 4, 5],
  period: 'manha',
  time: '07:10',
  estimatedMinutes: 5,
  confirmationLevel: 'foto',
  points: 10,
  skillId: 'sk1',
  childIds: ['c1'],
};

describe('TarefasService', () => {
  let service: TarefasService;
  let prisma: Record<string, any>;

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      skill: { findFirst: vi.fn().mockResolvedValue({ id: 'sk1' }) },
      choiceGroup: { findFirst: vi.fn() },
      taskTemplate: {
        create: vi.fn().mockResolvedValue({ id: 't1' }),
        findFirst: vi.fn(),
      },
      taskAssignment: { createMany: vi.fn() },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        TarefasService,
        { provide: PrismaService, useValue: prisma },
        { provide: Clock, useValue: new FixedClock('2026-12-09T12:00:00Z') },
      ],
    }).compile();
    service = moduleRef.get(TarefasService);
    vi.spyOn(service, 'get').mockResolvedValue({} as never);
  });

  it('cria o modelo, as atribuições e a auditoria na mesma transação', async () => {
    await service.create(user, input);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.taskTemplate.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        familyId: 'f1',
        title: 'Arrumar a cama',
        choiceGroupId: null,
      }),
      select: { id: true },
    });
    const steps = prisma.taskTemplate.create.mock.calls[0][0].data.steps;
    expect(steps).toEqual([
      { id: expect.any(String), label: 'Esticar o lençol' },
    ]);
    expect(prisma.taskAssignment.createMany).toHaveBeenCalledWith({
      data: [{ templateId: 't1', childId: 'c1', familyId: 'f1' }],
    });
    expect(prisma.auditEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'tarefa.criada',
        guardianId: 'g1',
      }),
    });
  });

  it('habilidade de outra família = 422 REFERENCIA_INVALIDA', async () => {
    prisma.skill.findFirst.mockResolvedValue(null);
    await expect(service.create(user, input)).rejects.toMatchObject({
      code: 'REFERENCIA_INVALIDA',
    });
    expect(prisma.skill.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sk1', OR: [{ familyId: null }, { familyId: 'f1' }] },
      }),
    );
  });

  it(`bloco "Eu escolho" cheio (${MAX_CHOICES} opções) = 422`, async () => {
    prisma.choiceGroup.findFirst.mockResolvedValue({
      _count: { templates: MAX_CHOICES },
    });
    await expect(
      service.create(user, { ...input, choiceGroupId: 'cg1' }),
    ).rejects.toMatchObject({
      code: 'REGRA_DE_NEGOCIO',
    });
  });

  it('tarefa de outra família = 404 (o escopo vai no where)', async () => {
    prisma.taskTemplate.findFirst.mockResolvedValue(null);
    await expect(
      service.update(user, 't9', { title: 'X' }),
    ).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' });
    expect(prisma.taskTemplate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 't9', familyId: 'f1' } }),
    );
  });
});
