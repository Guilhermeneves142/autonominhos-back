import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AppClaims, AuthUser } from './auth.types.js';

/**
 * Lê `Authorization: Bearer <jwt>` e carrega quem chama do banco a cada requisição.
 * - Responsável: `sub` = id do responsável (token sem `role` também é responsável).
 * - Criança: `sub` = id da criança e `pairingId`; o pareamento precisa estar ativo
 *   (revogar o aparelho derruba a sessão na próxima requisição).
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected async validate(
    claims: JwtClaims & AppClaims,
  ): Promise<AuthUser | null> {
    if (!claims.sub) return null;

    if (claims.role === 'crianca') {
      if (!claims.pairingId) return null;
      const pairing = await this.prisma.devicePairing.findFirst({
        where: {
          id: claims.pairingId,
          childId: claims.sub,
          pairedAt: { not: null },
          revokedAt: null,
        },
        select: {
          id: true,
          child: { select: { id: true, familyId: true, name: true } },
        },
      });
      if (!pairing) return null;
      return {
        role: 'crianca',
        id: pairing.child.id,
        childId: pairing.child.id,
        familyId: pairing.child.familyId,
        name: pairing.child.name,
        pairingId: pairing.id,
      };
    }

    const guardian = await this.prisma.guardian.findUnique({
      where: { id: claims.sub },
      select: { id: true, familyId: true, email: true, displayName: true },
    });
    return guardian
      ? {
          role: 'responsavel',
          id: guardian.id,
          familyId: guardian.familyId,
          email: guardian.email,
          name: guardian.displayName,
        }
      : null;
  }
}
