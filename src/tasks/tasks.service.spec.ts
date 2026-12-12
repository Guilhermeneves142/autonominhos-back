import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MAX_CHOICES, TasksService } from './tasks.service.js';
import type { CreateTemplateInput } from './tasks.schemas.js';

const user: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};

const input: CreateTemplateInput = {
  title: 'Arrumar a cama',
  icon: 'BedDouble',
  category: 'home',
  steps: [{ label: 'Esticar o lençol' }],
  weekdays: [1, 2, 3, 4, 5],
  period: 'morning',
  time: '07:10',
  estimatedMinutes: 5,
  confirmationLevel: 'photo',
  points: 10,
  skillId: 'sk1',
  childIds: ['c1'],
};

describe('TarefasService', () => {
  let service: TasksService;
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
        TasksService,
        { provide: PrismaService, useValue: prisma },
        { provide: Clock, useValue: new FixedClock('2026-12-09T12:00:00Z') },
      ],
    }).compile();
    service = moduleRef.get(TasksService);
    vi.spyOn(service, 'get').mockResolvedValue({} as never);
  });

  it('creates the template, the assignments and the audit in the same transaction', async () => {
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
        action: 'task.created',
        guardianId: 'g1',
      }),
    });
  });

  it('a skill from another family = 422 INVALID_REFERENCE', async () => {
    prisma.skill.findFirst.mockResolvedValue(null);
    await expect(service.create(user, input)).rejects.toMatchObject({
      code: 'INVALID_REFERENCE',
    });
    expect(prisma.skill.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sk1', OR: [{ familyId: null }, { familyId: 'f1' }] },
      }),
    );
  });

  it(`full "Eu escolho" block (${MAX_CHOICES} options) = 422`, async () => {
    prisma.choiceGroup.findFirst.mockResolvedValue({
      _count: { templates: MAX_CHOICES },
    });
    await expect(
      service.create(user, { ...input, choiceGroupId: 'cg1' }),
    ).rejects.toMatchObject({
      code: 'BUSINESS_RULE',
    });
  });

  it('a task from another family = 404 (the scope goes in the where)', async () => {
    prisma.taskTemplate.findFirst.mockResolvedValue(null);
    await expect(
      service.update(user, 't9', { title: 'X' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(prisma.taskTemplate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 't9', familyId: 'f1' } }),
    );
  });
});
