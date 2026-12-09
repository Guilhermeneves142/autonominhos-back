import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth.types.js';

/** Lê `Authorization: Bearer <jwt>` e carrega o responsável do banco a cada requisição. */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected async validate(claims: JwtClaims): Promise<AuthUser | null> {
    if (!claims.sub) return null;
    const guardian = await this.prisma.guardian.findUnique({
      where: { id: claims.sub },
      select: { id: true, familyId: true, email: true, displayName: true },
    });
    return guardian;
  }
}
