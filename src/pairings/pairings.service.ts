import { Injectable } from '@nestjs/common';
import type { TokenPairResponse } from '../auth/auth.responses.js';
import { AuthService } from '../auth/auth.service.js';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import {
  hashSecret,
  newPairingCode,
} from '../common/crypto/one-time-secret.js';
import { AppError } from '../common/errors/app-error.js';
import { Clock } from '../common/time/clock.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AttemptLimiter } from './attempt-limiter.js';
import type {
  PairedDeviceResponse,
  PairingCodeResponse,
} from './pairings.responses.js';
import type { ClaimPairingInput } from './pairings.schemas.js';

export const CODE_MINUTES = 10;
const CODE_ATTEMPTS = 5;

/**
 * Pareamento do aparelho da criança (ADR-0005): o responsável gera um código curto, a criança
 * digita e o aparelho recebe uma sessão só dela. Remover o aparelho derruba a sessão na hora.
 */
@Injectable()
export class PairingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly limiter: AttemptLimiter,
    private readonly clock: Clock,
  ) {}

  async list(user: GuardianUser): Promise<{ items: PairedDeviceResponse[] }> {
    const rows = await this.prisma.devicePairing.findMany({
      where: {
        familyId: user.familyId,
        pairedAt: { not: null },
        revokedAt: null,
      },
      select: { id: true, childId: true, deviceName: true, pairedAt: true },
      orderBy: { pairedAt: 'asc' },
    });
    return {
      items: rows.flatMap(({ pairedAt, ...row }) =>
        pairedAt ? [{ ...row, pairedAt: pairedAt.toISOString() }] : [],
      ),
    };
  }

  /** Cada criança tem um código em aberto por vez: gerar outro anula o anterior. */
  async create(
    user: GuardianUser,
    childId: string,
  ): Promise<PairingCodeResponse> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.tryCreate(user, childId);
      } catch (error) {
        // Código sorteado igual a um que está em aberto (P2002): sorteia outro.
        const collided =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!collided || attempt === CODE_ATTEMPTS) throw error;
      }
    }
  }

  private tryCreate(
    user: GuardianUser,
    childId: string,
  ): Promise<PairingCodeResponse> {
    const now = this.clock.now();
    const code = newPairingCode();
    const codeHash = hashSecret(code);
    return this.prisma.$transaction(async (tx) => {
      const child = await tx.child.findFirst({
        where: { id: childId, familyId: user.familyId },
        select: { name: true },
      });
      if (!child) throw AppError.notFound('Criança não encontrada.');
      await tx.devicePairing.deleteMany({
        where: {
          pairedAt: null,
          OR: [
            { childId, familyId: user.familyId },
            // Código vencido de qualquer família: libera o número para um novo sorteio.
            { codeHash, expiresAt: { lte: now } },
          ],
        },
      });
      const pairing = await tx.devicePairing.create({
        data: {
          familyId: user.familyId,
          childId,
          codeHash,
          createdById: user.id,
          expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
          createdAt: now,
        },
        select: { id: true, expiresAt: true },
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'pairing.created',
        summary: `Gerou um código para parear o aparelho de ${child.name}`,
      });
      return {
        id: pairing.id,
        childId,
        code,
        expiresAt: pairing.expiresAt.toISOString(),
      };
    });
  }

  /** Código errado, vencido ou já usado responde igual (404). */
  async claim(
    input: ClaimPairingInput,
    address: string,
  ): Promise<TokenPairResponse> {
    this.limiter.take(address);
    const now = this.clock.now();
    const pairing = await this.prisma.devicePairing.findFirst({
      where: {
        codeHash: hashSecret(input.code),
        pairedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        childId: true,
        familyId: true,
        child: { select: { name: true } },
      },
    });
    // Escrita condicional: de dois aparelhos com o mesmo código, só um entra.
    const claimed =
      pairing !== null &&
      (await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.devicePairing.updateMany({
          where: {
            id: pairing.id,
            pairedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: {
            pairedAt: now,
            deviceName: input.deviceName ?? null,
            // O número volta para o sorteio (o índice de code_hash é único).
            codeHash: `used:${pairing.id}`,
          },
        });
        if (count === 0) return false;
        // Sem responsável: quem digitou o código foi o aparelho.
        await recordAudit(tx, {
          familyId: pairing.familyId,
          guardianId: null,
          action: 'pairing.claimed',
          summary: `${input.deviceName ? `"${input.deviceName}"` : 'Um aparelho'} entrou no perfil de ${pairing.child.name}`,
        });
        return true;
      }));
    if (!claimed) {
      throw AppError.notFound(
        'Esse código não funcionou. Confira os números ou peça um novo.',
      );
    }
    this.limiter.giveBack(address);
    return this.auth.issueChildTokens(pairing.childId, pairing.id);
  }

  /** Remover de novo não muda nada. */
  async revoke(user: GuardianUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const pairing = await tx.devicePairing.findFirst({
        where: { id, familyId: user.familyId, pairedAt: { not: null } },
        select: { deviceName: true, child: { select: { name: true } } },
      });
      if (!pairing) throw AppError.notFound('Aparelho não encontrado.');
      const { count } = await tx.devicePairing.updateMany({
        where: { id, familyId: user.familyId, revokedAt: null },
        data: { revokedAt: this.clock.now() },
      });
      if (count === 0) return;
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'pairing.revoked',
        summary: `Desconectou ${pairing.deviceName ? `"${pairing.deviceName}"` : 'o aparelho'} de ${pairing.child.name}`,
      });
    });
  }
}
