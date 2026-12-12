import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AppClaims, AuthUser } from './auth.types.js';

/**
 * Reads `Authorization: Bearer <jwt>` and loads the caller from the database on every request.
 * - Guardian: `sub` = guardian id (a token without `role` is also a guardian).
 * - Child: `sub` = child id plus `pairingId`; the pairing must be active
 *   (revoking the device ends the session on the next request).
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

    if (claims.role === 'child') {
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
        role: 'child',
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
          role: 'guardian',
          id: guardian.id,
          familyId: guardian.familyId,
          email: guardian.email,
          name: guardian.displayName,
        }
      : null;
  }
}
