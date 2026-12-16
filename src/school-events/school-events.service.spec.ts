import { Test } from '@nestjs/testing';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { Clock } from '../common/time/clock.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  FiapSchoolMockAdapter,
  SchoolCalendarProvider,
} from './school-calendar.provider.js';
import { SchoolEventsService } from './school-events.service.js';

const user: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const child = {
  role: 'child',
  id: 'c1',
  childId: 'c1',
  familyId: 'f1',
} as AuthUser;

describe('SchoolEventsService', () => {
  let service: SchoolEventsService;
  let prisma: Record<string, any>;

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      family: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ timezone: 'America/Sao_Paulo' }),
      },
      child: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1' }),
        findMany: vi.fn().mockResolvedValue([{ id: 'c1' }]),
      },
      schoolEvent: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(),
        delete: vi.fn(),
        createManyAndReturn: vi.fn().mockResolvedValue([]),
      },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        SchoolEventsService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { notify: vi.fn() } },
        // 02:00 UTC ainda é dia 9 em São Paulo.
        {
          provide: Clock,
          useValue: { now: () => new Date('2026-12-10T02:00:00Z') },
        },
        { provide: SchoolCalendarProvider, useClass: FiapSchoolMockAdapter },
      ],
    }).compile();
    service = moduleRef.get(SchoolEventsService);
  });

  it('sem datas, lista 31 dias a partir de hoje no fuso da família', async () => {
    await service.list(user, {});
    expect(prisma.schoolEvent.findMany.mock.calls[0][0].where).toEqual({
      familyId: 'f1',
      date: {
        gte: new Date('2026-12-09T00:00:00Z'),
        lte: new Date('2027-01-08T00:00:00Z'),
      },
    });
  });

  it('a criança só lista as próprias linhas', async () => {
    await service.list(child, {});
    expect(prisma.schoolEvent.findMany.mock.calls[0][0].where).toMatchObject({
      childId: 'c1',
    });
    await expect(service.list(child, { childId: 'c2' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('recusa intervalo maior que 62 dias', async () => {
    await expect(
      service.list(user, { from: '2026-01-01', to: '2026-12-31' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('o que vem da FIAP School não pode ser alterado nem apagado', async () => {
    prisma.schoolEvent.findFirst.mockResolvedValue({
      title: 'Prova',
      source: 'fiap',
    });
    await expect(
      service.update(user, 'x', { title: 'Outra' }),
    ).rejects.toMatchObject({ code: 'BUSINESS_RULE' });
    await expect(service.remove(user, 'x')).rejects.toMatchObject({
      code: 'BUSINESS_RULE',
    });
    expect(prisma.schoolEvent.update).not.toHaveBeenCalled();
    expect(prisma.schoolEvent.delete).not.toHaveBeenCalled();
  });

  it('sincronizar pula duplicados e só audita quando há novidade', async () => {
    await expect(service.sync(user, {})).resolves.toEqual({ created: 0 });
    expect(prisma.schoolEvent.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(prisma.auditEntry.create).not.toHaveBeenCalled();
  });
});
