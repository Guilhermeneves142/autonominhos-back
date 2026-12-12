import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { __Name__Service } from './__name__.service.js';

const user: GuardianUser = { role: 'guardian', id: 'g1', familyId: 'f1', email: 'a@b.com', name: 'Ana' };

// Unitário do service: Prisma falso, testa as REGRAS (gabarito: src/tasks/*.service.spec.ts).
describe('__Nome__Service', () => {
  let service: __Name__Service;
  let prisma: Record<string, any>;

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      __model__: { findFirst: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [__Name__Service, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(__Name__Service);
  });

  it('registro de outra família = 404 (o escopo vai no where)', async () => {
    prisma.__model__.findFirst.mockResolvedValue(null);
    await expect(service.get(user, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(prisma.__model__.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'x', familyId: 'f1' } }));
  });

  // TODO(modulo): um teste por regra de negócio do service.
});
