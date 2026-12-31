import { Test } from '@nestjs/testing';
import { AuthService } from '../auth/auth.service.js';
import type { GuardianUser } from '../auth/auth.types.js';
import { hashSecret } from '../common/crypto/one-time-secret.js';
import { Clock, FixedClock } from '../common/time/clock.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AttemptLimiter, MAX_FAILURES } from './attempt-limiter.js';
import { PairingsService } from './pairings.service.js';

const user: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const collision = () =>
  new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('PairingsService', () => {
  let service: PairingsService;
  let prisma: Record<string, any>;
  const auth = { issueChildTokens: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      child: { findFirst: vi.fn().mockResolvedValue({ name: 'Lia' }) },
      devicePairing: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(({ data }) =>
          Promise.resolve({ id: 'p1', expiresAt: data.expiresAt }),
        ),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn(),
      },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        PairingsService,
        AttemptLimiter,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthService, useValue: auth },
        { provide: Clock, useValue: new FixedClock('2026-12-28T12:00:00Z') },
      ],
    }).compile();
    service = moduleRef.get(PairingsService);
  });

  it('gera 6 dígitos que valem 10 minutos e guarda só o hash', async () => {
    const pairing = await service.create(user, 'c1');
    expect(pairing.code).toMatch(/^\d{6}$/);
    expect(pairing.expiresAt).toBe('2026-12-28T12:10:00.000Z');
    const { data } = prisma.devicePairing.create.mock.calls[0][0];
    expect(data.codeHash).toBe(hashSecret(pairing.code));
    expect(JSON.stringify(data)).not.toContain(pairing.code);
  });

  it('sorteia outro código quando o primeiro já está em uso', async () => {
    prisma.devicePairing.create.mockRejectedValueOnce(collision());
    await expect(service.create(user, 'c1')).resolves.toMatchObject({
      id: 'p1',
    });
    expect(prisma.devicePairing.create).toHaveBeenCalledTimes(2);
  });

  it('desiste depois de cinco colisões seguidas', async () => {
    prisma.devicePairing.create.mockRejectedValue(collision());
    await expect(service.create(user, 'c1')).rejects.toMatchObject({
      code: 'P2002',
    });
    expect(prisma.devicePairing.create).toHaveBeenCalledTimes(5);
  });

  it('não emite sessão quando outro aparelho usou o código antes', async () => {
    prisma.devicePairing.findFirst.mockResolvedValue({
      id: 'p1',
      childId: 'c1',
      familyId: 'f1',
      child: { name: 'Lia' },
    });
    prisma.devicePairing.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.claim({ code: '123456' }, '1.1.1.1'),
    ).rejects.toMatchObject({ status: 404 });
    expect(auth.issueChildTokens).not.toHaveBeenCalled();
    expect(prisma.auditEntry.create).not.toHaveBeenCalled();
  });

  it('bloqueia o endereço que erra demais, sem consultar o banco', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) {
      await expect(
        service.claim({ code: '000000' }, '1.1.1.1'),
      ).rejects.toMatchObject({ status: 404 });
    }
    prisma.devicePairing.findFirst.mockClear();
    await expect(
      service.claim({ code: '000000' }, '1.1.1.1'),
    ).rejects.toMatchObject({ status: 429, code: 'TOO_MANY_REQUESTS' });
    expect(prisma.devicePairing.findFirst).not.toHaveBeenCalled();
  });
});
