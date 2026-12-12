import { Test } from '@nestjs/testing';
import type { ChildUser, GuardianUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PreferencesService } from './preferences.service.js';
import { defaultPreferences } from './preferences.schemas.js';

const guardian: GuardianUser = {
  role: 'guardian',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const child: ChildUser = {
  role: 'child',
  id: 'c1',
  childId: 'c1',
  familyId: 'f1',
  pairingId: 'p1',
  name: 'Lia',
};

describe('PreferencesService', () => {
  let service: PreferencesService;
  let prisma: Record<string, any>;

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      child: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1', name: 'Lia' }),
      },
      childPreferences: { findUnique: vi.fn(), upsert: vi.fn() },
      guardianPreferences: { findUnique: vi.fn(), upsert: vi.fn() },
      auditEntry: { create: vi.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        PreferencesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = moduleRef.get(PreferencesService);
  });

  it('returns the defaults when the child has no row yet', async () => {
    prisma.childPreferences.findUnique.mockResolvedValue(null);
    await expect(service.getForChild(guardian, 'c1')).resolves.toEqual(
      defaultPreferences,
    );
  });

  it("looks the child up inside the user's family", async () => {
    prisma.childPreferences.findUnique.mockResolvedValue(null);
    await service.getForChild(guardian, 'c1');
    expect(prisma.child.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', familyId: 'f1' } }),
    );
  });

  it('a child cannot read the preferences of another child', async () => {
    await expect(service.getForChild(child, 'c2')).rejects.toMatchObject({
      status: 404,
    });
    expect(prisma.childPreferences.findUnique).not.toHaveBeenCalled();
  });

  it('a child from another family is not found', async () => {
    prisma.child.findFirst.mockResolvedValue(null);
    await expect(service.getForChild(guardian, 'c9')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('updates and records the audit in the same transaction', async () => {
    prisma.childPreferences.upsert.mockResolvedValue({
      ...defaultPreferences,
      fontLevel: 4,
    });
    const result = await service.updateForChild(guardian, 'c1', {
      fontLevel: 4,
    });
    expect(result.fontLevel).toBe(4);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.auditEntry.create).toHaveBeenCalledTimes(1);
  });

  it('does not touch the database when the child is from another family', async () => {
    prisma.child.findFirst.mockResolvedValue(null);
    await expect(
      service.updateForChild(guardian, 'c9', { sounds: false }),
    ).rejects.toMatchObject({ status: 404 });
    expect(prisma.childPreferences.upsert).not.toHaveBeenCalled();
  });
});
