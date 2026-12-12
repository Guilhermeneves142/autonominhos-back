import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { __Name__Service } from './__name__.service.js';

const user: GuardianUser = { role: 'guardian', id: 'g1', familyId: 'f1', email: 'a@b.com', name: 'Ana' };

// Service unit test: fake Prisma, tests the RULES (template: src/tasks/*.service.spec.ts).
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

  it('a record from another family = 404 (the scope goes in the where)', async () => {
    prisma.__model__.findFirst.mockResolvedValue(null);
    await expect(service.get(user, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(prisma.__model__.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'x', familyId: 'f1' } }));
  });

  // TODO(module): one test per business rule of the service.
});
