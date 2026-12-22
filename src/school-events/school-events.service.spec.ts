import { Test } from '@nestjs/testing';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { addDays } from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  FiapSchoolMockAdapter,
  SchoolCalendarProvider,
} from './school-calendar.provider.js';
import { SchoolEventsService } from './school-events.service.js';
import { StudyPlansService, studyWeekdays } from './study-plans.service.js';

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
  let calendar: { fetchEvents: ReturnType<typeof vi.fn> };
  let notify: ReturnType<typeof vi.fn>;
  let end: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const mock = new FiapSchoolMockAdapter();
    calendar = { fetchEvents: vi.fn(mock.fetchEvents.bind(mock)) };
    notify = vi.fn();
    end = vi.fn().mockResolvedValue(true);
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      family: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ timezone: 'America/Sao_Paulo' }),
      },
      child: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1' }),
        findMany: vi.fn().mockResolvedValue([{ id: 'c1', name: 'Theo' }]),
      },
      schoolEvent: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(),
        delete: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        createManyAndReturn: vi.fn().mockResolvedValue([]),
      },
      notification: { deleteMany: vi.fn() },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        SchoolEventsService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { notify } },
        {
          provide: StudyPlansService,
          useValue: { end, endFinished: vi.fn(), create: vi.fn() },
        },
        // 02:00 UTC ainda é dia 9 em São Paulo.
        {
          provide: Clock,
          useValue: { now: () => new Date('2026-12-10T02:00:00Z') },
        },
        { provide: SchoolCalendarProvider, useValue: calendar },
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
    await expect(service.sync(user, {})).resolves.toEqual({
      created: 0,
      updated: 0,
      cancelled: 0,
    });
    expect(prisma.schoolEvent.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(prisma.auditEntry.create).not.toHaveBeenCalled();
  });

  describe('mudanças que vêm da escola', () => {
    const stored = {
      id: 'e1',
      childId: 'c1',
      externalId: 'x1',
      kind: 'exam',
      title: 'Prova de História',
      subject: 'Brasil Colônia',
      date: new Date('2026-12-14T00:00:00Z'),
      time: '08:00',
      studyTaskId: 't1',
    };
    const entry = {
      childId: 'c1',
      externalId: 'x1',
      kind: 'exam',
      title: 'Prova de História',
      subject: 'Brasil Colônia',
      date: '2026-12-14',
      time: '08:00',
    };
    beforeEach(() => prisma.schoolEvent.findMany.mockResolvedValue([stored]));

    it('remarcou: muda o dia, encerra o plano e avisa', async () => {
      calendar.fetchEvents.mockResolvedValue([
        { ...entry, date: '2026-12-18' },
      ]);
      await expect(service.sync(user, {})).resolves.toEqual({
        created: 0,
        updated: 1,
        cancelled: 0,
      });
      expect(prisma.schoolEvent.updateMany.mock.calls[0][0].data.date).toEqual(
        new Date('2026-12-18T00:00:00Z'),
      );
      expect(end).toHaveBeenCalledWith(prisma, 'f1', 't1', '2026-12-09');
      expect(notify).toHaveBeenCalledExactlyOnceWith(
        prisma,
        expect.objectContaining({
          title: 'Prova remarcada',
          body: expect.stringContaining('agora em 18/12 às 08:00'),
          refId: 'e1',
        }),
      );
    });

    it('mudou só a hora: avisa e o plano continua', async () => {
      calendar.fetchEvents.mockResolvedValue([{ ...entry, time: '10:00' }]);
      await service.sync(user, {});
      expect(end).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledOnce();
    });

    it('corrigiu só o título: atualiza sem avisar', async () => {
      calendar.fetchEvents.mockResolvedValue([{ ...entry, title: 'História' }]);
      await expect(service.sync(user, {})).resolves.toMatchObject({
        updated: 1,
      });
      expect(notify).not.toHaveBeenCalled();
    });

    it('cancelou: sai da agenda, encerra o plano e avisa sem link', async () => {
      calendar.fetchEvents.mockResolvedValue([{ ...entry, cancelled: true }]);
      await expect(service.sync(user, {})).resolves.toEqual({
        created: 0,
        updated: 0,
        cancelled: 1,
      });
      expect(prisma.schoolEvent.deleteMany).toHaveBeenCalledWith({
        where: { id: 'e1', familyId: 'f1' },
      });
      expect(end).toHaveBeenCalled();
      expect(
        prisma.schoolEvent.createManyAndReturn.mock.calls[0][0].data,
      ).toEqual([]);
      expect(notify.mock.calls[0][1]).toMatchObject({
        title: 'Prova cancelada',
      });
      expect(notify.mock.calls[0][1].refId).toBeUndefined();
    });

    it('cancelou o que já passou: fica como história', async () => {
      prisma.schoolEvent.findMany.mockResolvedValue([
        { ...stored, date: new Date('2026-12-08T00:00:00Z') },
      ]);
      calendar.fetchEvents.mockResolvedValue([{ ...entry, cancelled: true }]);
      await expect(service.sync(user, {})).resolves.toMatchObject({
        cancelled: 0,
      });
      expect(prisma.schoolEvent.deleteMany).not.toHaveBeenCalled();
    });

    it('sumiu da resposta não é cancelamento', async () => {
      calendar.fetchEvents.mockResolvedValue([]);
      await expect(service.sync(user, {})).resolves.toEqual({
        created: 0,
        updated: 0,
        cancelled: 0,
      });
      expect(prisma.schoolEvent.deleteMany).not.toHaveBeenCalled();
    });
  });
});

describe('FiapSchoolMockAdapter', () => {
  it('o mesmo compromisso nunca muda de data de um dia para o outro', async () => {
    const adapter = new FiapSchoolMockAdapter();
    const dates = new Map<string, string>();
    for (let i = 0; i < 40; i++) {
      const today = addDays('2026-12-09', i);
      const entries = await adapter.fetchEvents(['c1'], today);
      expect(entries).toHaveLength(2);
      for (const e of entries) {
        expect(e.date >= today).toBe(true);
        expect(dates.get(e.externalId) ?? e.date).toBe(e.date);
        dates.set(e.externalId, e.date);
      }
    }
    expect(dates.size).toBeGreaterThan(4);
  });
});

describe('studyWeekdays', () => {
  it('perto da prova, só os dias até a véspera', () => {
    // 09/12/2026 é quarta; a prova é no sábado.
    expect(studyWeekdays('2026-12-09', '2026-12-12')).toEqual([3, 4, 5]);
    // De sexta a segunda: a véspera é domingo.
    expect(studyWeekdays('2026-12-11', '2026-12-14')).toEqual([0, 5, 6]);
  });

  it('com uma semana ou mais, todos os dias', () => {
    expect(studyWeekdays('2026-12-09', '2026-12-30')).toHaveLength(7);
  });
});
