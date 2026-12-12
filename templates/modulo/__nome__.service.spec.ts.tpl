import { Test } from '@nestjs/testing';
import type { GuardianUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { __Nome__Service } from './__nome__.service.js';

const user: GuardianUser = { role: 'responsavel', id: 'g1', familyId: 'f1', email: 'a@b.com', name: 'Ana' };

// Unitário do service: Prisma falso, testa as REGRAS (gabarito: src/tarefas/*.service.spec.ts).
describe('__Nome__Service', () => {
  let service: __Nome__Service;
  let prisma: Record<string, any>;

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      __modelo__: { findFirst: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [__Nome__Service, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(__Nome__Service);
  });

  it('registro de outra família = 404 (o escopo vai no where)', async () => {
    prisma.__modelo__.findFirst.mockResolvedValue(null);
    await expect(service.get(user, 'x')).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' });
    expect(prisma.__modelo__.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'x', familyId: 'f1' } }));
  });

  // TODO(modulo): um teste por regra de negócio do service.
});
