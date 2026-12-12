import { HttpStatus, Injectable } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AppError } from '../common/errors/app-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  toTokenPairResponse,
  type TokenPairResponse,
} from './auth.responses.js';
import type { SignInInput, SignUpInput } from './auth.schemas.js';
import type { AppClaims } from './auth.types.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /** Creates the family and the first guardian and already returns the tokens (user data: GET /auth/me). */
  async signUp(input: SignUpInput): Promise<TokenPairResponse> {
    const passwordHash = await this.hasher.hash(input.password);
    try {
      // Insert and handle the uniqueness violation: checking first would open a race.
      const guardian = await this.prisma.$transaction(async (tx) => {
        const family = await tx.family.create({
          data: {
            name: input.familyName,
            ...(input.timezone ? { timezone: input.timezone } : {}),
          },
        });
        return tx.guardian.create({
          data: {
            familyId: family.id,
            email: input.email,
            passwordHash,
            displayName: input.displayName,
            preferences: { create: {} },
          },
          select: { id: true },
        });
      });
      return this.session(guardian.id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AppError.conflict(
          'ALREADY_EXISTS',
          'Já existe uma conta com esse e-mail.',
        );
      }
      throw error;
    }
  }

  async signIn(input: SignInInput): Promise<TokenPairResponse> {
    const found = await this.prisma.guardian.findUnique({
      where: { email: input.email },
      select: { id: true, passwordHash: true },
    });
    // Without an account, verify() checks a fake hash: timing does not reveal which e-mails exist.
    const valid = await this.hasher.verify(input.password, found?.passwordHash);
    if (!valid || !found) {
      throw new AppError(
        'INVALID_CREDENTIALS',
        'E-mail ou senha incorretos.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (this.hasher.needsRehash(found.passwordHash)) {
      await this.prisma.guardian.update({
        where: { id: found.id },
        data: { passwordHash: await this.hasher.hash(input.password) },
      });
    }
    return this.session(found.id);
  }

  /**
   * Session of the child's device (ADR-0005). Called by pairing (module 1) after
   * marking the pairing as `pairedAt`. The token is only valid while the pairing is not revoked.
   */
  async issueChildTokens(
    childId: string,
    pairingId: string,
  ): Promise<TokenPairResponse> {
    const claims: AppClaims = { role: 'child', pairingId };
    return toTokenPairResponse(
      await this.tokens.issue(childId, {
        claims: { ...claims },
        method: 'pairing',
      }),
    );
  }

  async refresh(refreshToken: string): Promise<TokenPairResponse> {
    return toTokenPairResponse(await this.tokens.refresh(refreshToken));
  }

  async signOut(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  /** Only the id goes in the token (`sub`); name, e-mail and family stay in the database and come out of GET /auth/me. */
  private async session(guardianId: string): Promise<TokenPairResponse> {
    const claims: AppClaims = { role: 'guardian' };
    const tokens = await this.tokens.issue(guardianId, {
      method: 'password',
      claims: { ...claims },
    });
    return toTokenPairResponse(tokens);
  }
}
