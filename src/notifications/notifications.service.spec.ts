import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { Clock } from '../common/time/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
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

  beforeEach(async () => {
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
        { provide: Clock, useValue: { now: () => NOW } },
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
