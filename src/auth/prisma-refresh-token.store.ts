import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Guarda os refresh tokens no Postgres, para sobreviver a reinício e a mais de uma instância. */
@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({ where: { id } });
    if (!row) return undefined;
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt ? { usedAt: row.usedAt } : {}),
      ...(row.claims ? { claims: row.claims as Record<string, unknown> } : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.prisma.refreshToken.create({
      data: {
        id: record.id,
        familyId: record.familyId,
        userId: record.userId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        familyExpiresAt: record.familyExpiresAt,
        usedAt: record.usedAt ?? null,
        claims:
          (record.claims as Prisma.InputJsonValue | undefined) ??
          Prisma.JsonNull,
      },
    });
    // Mantém a tabela pequena: some com famílias que já passaram do prazo absoluto.
    const expired = { familyExpiresAt: { lt: record.createdAt } };
    const old = await this.prisma.refreshToken.findMany({
      where: expired,
      select: { familyId: true },
      distinct: ['familyId'],
      take: 100,
    });
    if (old.length > 0) {
      const familyIds = old.map((o) => o.familyId);
      await this.prisma.$transaction([
        this.prisma.refreshToken.deleteMany({
          where: { familyId: { in: familyIds } },
        }),
        this.prisma.revokedTokenFamily.deleteMany({
          where: { familyId: { in: familyIds } },
        }),
      ]);
    }
  }

  /** Uma escrita condicional: de várias chamadas simultâneas, só uma ganha. */
  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return result.count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.prisma.revokedTokenFamily.createMany({
      data: [{ familyId }],
      skipDuplicates: true,
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const found = await this.prisma.revokedTokenFamily.findUnique({
      where: { familyId },
    });
    return found !== null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.prisma.refreshToken.findMany({
      where: { userId },
      select: { familyId: true },
      distinct: ['familyId'],
    });
    if (families.length === 0) return;
    await this.prisma.revokedTokenFamily.createMany({
      data: families.map((f) => ({ familyId: f.familyId })),
      skipDuplicates: true,
    });
  }
}
