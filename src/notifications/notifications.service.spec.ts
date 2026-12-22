import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { Clock } from '../common/time/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StudyPlansService } from '../school-events/study-plans.service.js';
import { NotificationsService } from './notifications.service.js';

const user: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const NOW = new Date('2026-12-10T15:00:00Z');

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: Record<string, any>;
  const endFinished = vi.fn();
  let now = NOW;

  beforeEach(async () => {
    now = NOW;
    prisma = {
      family: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ timezone: 'America/Sao_Paulo' }),
      },
      guardian: {
        findMany: vi.fn().mockResolvedValue([{ id: 'g1' }, { id: 'g2' }]),
      },
      schoolEvent: { findMany: vi.fn().mockResolvedValue([]) },
      taskOccurrence: { groupBy: vi.fn().mockResolvedValue([]) },
      child: { findMany: vi.fn().mockResolvedValue([]) },
      notificationPreferences: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      notification: {
        createMany: vi.fn(),
        findFirst: vi.fn().mockResolvedValue(null),
        updateMany: vi.fn(),
        count: vi.fn().mockResolvedValue(3),
      },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: Clock, useValue: { now: () => now } },
        { provide: StudyPlansService, useValue: { endFinished } },
      ],
    }).compile();
    service = moduleRef.get(NotificationsService);
  });

  it('avisa cada responsável da família', async () => {
    await service.notify(prisma as never, {
      familyId: 'f1',
      kind: 'help',
      title: 't',
      body: 'b',
    });
    const { data } = prisma.notification.createMany.mock.calls[0][0];
    expect(
      data.map((n: { recipientGuardianId: string }) => n.recipientGuardianId),
    ).toEqual(['g1', 'g2']);
  });

  it('não avisa quem desligou aquele tipo', async () => {
    prisma.guardian.findMany.mockResolvedValue([
      { id: 'g1', notificationPreferences: { school: false } },
      { id: 'g2', notificationPreferences: null },
    ]);
    await service.notify(prisma as never, {
      familyId: 'f1',
      kind: 'school',
      title: 'Nova prova',
      body: 'Theo',
    });
    expect(prisma.notification.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ recipientGuardianId: 'g2' }),
    ]);
  });

  it('o que não dá para desligar sempre chega', async () => {
    prisma.guardian.findMany.mockResolvedValue([
      {
        id: 'g1',
        notificationPreferences: {
          summary: false,
          help: false,
          school: false,
          submitted: false,
        },
      },
    ]);
    await service.notify(prisma as never, {
      familyId: 'f1',
      kind: 'redemption',
      title: 'Troca',
      body: 'Bia',
    });
    expect(prisma.notification.createMany.mock.calls[0][0].data).toHaveLength(
      1,
    );
  });

  it('sem linha de preferências, tudo ligado; salvar grava só o enviado', async () => {
    await expect(service.getPreferences(user)).resolves.toEqual({
      summary: true,
      help: true,
      school: true,
      submitted: true,
    });
    await service.updatePreferences(user, { school: false });
    expect(prisma.notificationPreferences.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { guardianId: 'g1' },
        create: { guardianId: 'g1', school: false },
        update: { school: false },
      }),
    );
  });

  it('lembra da prova de amanhã com chave que não repete', async () => {
    prisma.schoolEvent.findMany.mockResolvedValue([
      {
        id: 'e1',
        childId: 'c1',
        kind: 'exam',
        title: 'Frações',
        date: new Date('2026-12-11T00:00:00Z'),
        child: { name: 'Theo' },
      },
    ]);
    await expect(service.unreadCount(user)).resolves.toEqual({ count: 3 });
    expect(prisma.notification.createMany.mock.calls[0][0]).toMatchObject({
      skipDuplicates: true,
      data: [
        {
          title: 'Prova é amanhã',
          body: 'Theo · Frações',
          dedupeKey: 'upcoming:e1:2026-12-11',
        },
        { recipientGuardianId: 'g2' },
      ],
    });
  });

  describe('resumo do dia', () => {
    const rows = [
      { childId: 'c1', status: 'completed', _count: { _all: 2 } },
      { childId: 'c1', status: 'submitted', _count: { _all: 1 } },
      { childId: 'c1', status: 'scheduled', _count: { _all: 1 } },
      { childId: 'c2', status: 'completed', _count: { _all: 1 } },
    ];
    const children = [
      { id: 'c1', name: 'Theo' },
      { id: 'c2', name: 'Lia' },
    ];

    it('depois das 20h resume o dia sem cobrar o que ficou', async () => {
      now = new Date('2026-12-10T23:30:00Z'); // 20h30 em São Paulo
      prisma.taskOccurrence.groupBy.mockResolvedValue(rows);
      prisma.child.findMany.mockResolvedValue(children);
      await service.unreadCount(user);
      const calls = prisma.notification.createMany.mock.calls.map(
        (c: any[]) => c[0].data[0],
      );
      expect(calls).toContainEqual(
        expect.objectContaining({
          kind: 'summary',
          title: 'Resumo do dia',
          body: 'Theo fez 2 de 4 · Lia fez 1 de 1 · 1 aguarda sua aprovação',
          dedupeKey: 'summary:2026-12-10',
        }),
      );
    });

    it('antes das 20h não resume', async () => {
      prisma.taskOccurrence.groupBy.mockResolvedValue(rows);
      await service.unreadCount(user);
      expect(prisma.taskOccurrence.groupBy).not.toHaveBeenCalled();
    });

    const school = (day: string, time: string | null, title: string) => ({
      id: title,
      childId: 'c1',
      kind: 'event',
      title,
      time,
      date: new Date(`${day}T00:00:00Z`),
      child: { name: 'Theo' },
    });
    const summaryBody = () =>
      prisma.notification.createMany.mock.calls
        .map((c: any[]) => c[0].data[0])
        .find((n: { kind: string }) => n.kind === 'summary')?.body;

    it('inclui os compromissos da escola das próximas 48 h, nem antes nem depois', async () => {
      now = new Date('2026-12-10T23:30:00Z'); // 20h30 em São Paulo
      prisma.taskOccurrence.groupBy.mockResolvedValue(rows);
      prisma.child.findMany.mockResolvedValue(children);
      prisma.schoolEvent.findMany.mockImplementation((args: any) =>
        // O lembrete de prova e entrega filtra por tipo; aqui só interessa o resumo.
        args.where.kind
          ? []
          : [
              school('2026-12-10', '14:00', 'Já passou'),
              school('2026-12-10', null, 'Hoje sem hora'),
              school('2026-12-10', '21:00', 'Recital'),
              school('2026-12-11', '08:00', 'Feira'),
              school('2026-12-12', null, 'Passeio'),
              school('2026-12-12', '21:00', 'Depois das 48 h'),
            ],
      );
      await service.unreadCount(user);
      expect(summaryBody()).toBe(
        'Theo fez 2 de 4 · Lia fez 1 de 1 · 1 aguarda sua aprovação · ' +
          'Na escola: Recital (Theo) hoje às 21:00, Feira (Theo) amanhã às 08:00, Passeio (Theo) em 2 dias',
      );
    });

    it('dia sem tarefa, mas com compromisso próximo, gera resumo', async () => {
      now = new Date('2026-12-10T23:30:00Z');
      prisma.schoolEvent.findMany.mockImplementation((args: any) =>
        args.where.kind
          ? []
          : ['A', 'B', 'C', 'D', 'E'].map((t) =>
              school('2026-12-11', '08:00', t),
            ),
      );
      await service.unreadCount(user);
      expect(summaryBody()).toBe(
        'Na escola: A (Theo) amanhã às 08:00, B (Theo) amanhã às 08:00, C (Theo) amanhã às 08:00 e mais 2',
      );
    });

    it('encerra os planos de estudo vencidos antes de resumir', async () => {
      await service.unreadCount(user);
      expect(endFinished).toHaveBeenCalledWith('f1', '2026-12-10');
    });

    it('dia sem tarefa nem compromisso não gera resumo', async () => {
      now = new Date('2026-12-10T23:30:00Z');
      await service.unreadCount(user);
      expect(prisma.notification.createMany).not.toHaveBeenCalled();
    });

    it('respeita quem desligou o resumo', async () => {
      now = new Date('2026-12-10T23:30:00Z');
      prisma.taskOccurrence.groupBy.mockResolvedValue(rows);
      prisma.child.findMany.mockResolvedValue(children);
      prisma.guardian.findMany.mockResolvedValue([
        {
          id: 'g1',
          notificationPreferences: {
            summary: false,
            help: true,
            school: true,
            submitted: true,
          },
        },
        { id: 'g2' },
      ]);
      await service.unreadCount(user);
      const data = prisma.notification.createMany.mock.calls[0][0].data;
      expect(data).toHaveLength(1);
      expect(data[0].recipientGuardianId).toBe('g2');
    });
  });

  it('aviso de outro responsável = 404', async () => {
    await expect(service.markRead(user, 'x')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(prisma.notification.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'x', familyId: 'f1', recipientGuardianId: 'g1' },
      }),
    );
  });
});
