import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { AuthService } from '../auth/auth.service.js';
import type { GuardianUser } from '../auth/auth.types.js';
import { hashSecret } from '../common/crypto/one-time-secret.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InvitesService } from './invites.service.js';

const user: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const accept = { token: 't', displayName: 'Rafa', password: 'strong-pass-1' };

describe('InvitesService', () => {
  let service: InvitesService;
  let prisma: Record<string, any>;
  const auth = { issueGuardianTokens: vi.fn() };
  const notifications = { notify: vi.fn() };
  const hasher = { hash: vi.fn().mockResolvedValue('hash') };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      guardian: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'g2' }),
      },
      familyInvite: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUniqueOrThrow: vi
          .fn()
          .mockResolvedValue({ familyId: 'f1', email: 'rafa@b.com' }),
        create: vi.fn(({ data }) => Promise.resolve({ id: 'i1', ...data })),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        InvitesService,
        { provide: PrismaService, useValue: prisma },
        { provide: PasswordHasher, useValue: hasher },
        { provide: AuthService, useValue: auth },
        { provide: NotificationsService, useValue: notifications },
        { provide: Clock, useValue: new FixedClock('2026-12-28T12:00:00Z') },
      ],
    }).compile();
    service = moduleRef.get(InvitesService);
  });

  const pending = () =>
    prisma.familyInvite.findFirst.mockResolvedValue({
      email: 'rafa@b.com',
      expiresAt: new Date('2027-01-01T00:00:00Z'),
      family: { name: 'Família' },
      invitedBy: null,
    });

  it('vale 7 dias e guarda só o hash do token', async () => {
    const invite = await service.create(user, { email: 'rafa@b.com' });
    expect(invite.expiresAt).toBe('2027-01-04T12:00:00.000Z');
    const { data } = prisma.familyInvite.create.mock.calls[0][0];
    expect(data.tokenHash).toBe(hashSecret(invite.token));
    expect(JSON.stringify(data)).not.toContain(invite.token);
  });

  it('não convida quem já tem conta', async () => {
    prisma.guardian.findUnique.mockResolvedValue({ familyId: 'f1' });
    await expect(
      service.create(user, { email: 'rafa@b.com' }),
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_EXISTS' });
    expect(prisma.familyInvite.create).not.toHaveBeenCalled();
  });

  it('convite inválido nem chega a calcular o hash da senha', async () => {
    await expect(service.accept(accept)).rejects.toMatchObject({ status: 404 });
    expect(hasher.hash).not.toHaveBeenCalled();
  });

  it('de dois aceites ao mesmo tempo, o segundo não cria conta', async () => {
    pending();
    prisma.familyInvite.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.accept(accept)).rejects.toMatchObject({ status: 404 });
    expect(prisma.guardian.create).not.toHaveBeenCalled();
    expect(auth.issueGuardianTokens).not.toHaveBeenCalled();
  });

  it('avisa a família antes de criar a conta nova (quem entra não recebe o aviso)', async () => {
    pending();
    await service.accept(accept);
    expect(notifications.notify.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.guardian.create.mock.invocationCallOrder[0],
    );
    expect(auth.issueGuardianTokens).toHaveBeenCalledWith('g2');
  });
});
