import { HttpStatus, Injectable } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AppError } from '../common/errors/app-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  toTokenPairResponse,
  type SessionResponse,
  type TokenPairResponse,
} from './auth.responses.js';
import type { SignInInput, SignUpInput } from './auth.schemas.js';
import type { AppClaims, GuardianUser } from './auth.types.js';

const guardianSelect = {
  id: true,
  familyId: true,
  email: true,
  displayName: true,
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /** Cria a família e o primeiro responsável e já devolve a sessão. */
  async signUp(input: SignUpInput): Promise<SessionResponse> {
    const passwordHash = await this.hasher.hash(input.password);
    try {
      // Insere e trata a violação de unicidade: consultar antes abriria uma corrida.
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
          select: guardianSelect,
        });
      });
      return this.session(toGuardianUser(guardian));
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AppError.conflict(
          'JA_EXISTE',
          'Já existe uma conta com esse e-mail.',
        );
      }
      throw error;
    }
  }

  async signIn(input: SignInInput): Promise<SessionResponse> {
    const found = await this.prisma.guardian.findUnique({
      where: { email: input.email },
    });
    // Sem conta, verify() confere um hash falso: o tempo não revela quais e-mails existem.
    const valid = await this.hasher.verify(input.password, found?.passwordHash);
    if (!valid || !found) {
      throw new AppError(
        'CREDENCIAIS_INVALIDAS',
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
    return this.session(toGuardianUser(found));
  }

  /**
   * Sessão do aparelho da criança (ADR-0005). Chamado pelo pareamento (módulo 1) depois
   * de marcar o pareamento como `pairedAt`. O token só vale enquanto o pareamento não for revogado.
   */
  async issueChildTokens(
    childId: string,
    pairingId: string,
  ): Promise<TokenPairResponse> {
    const claims: AppClaims = { role: 'crianca', pairingId };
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

  private async session(user: GuardianUser): Promise<SessionResponse> {
    const claims: AppClaims = { role: 'responsavel' };
    const tokens = await this.tokens.issue(user.id, {
      method: 'password',
      claims: { ...claims },
    });
    return { user, tokens: toTokenPairResponse(tokens) };
  }
}

function toGuardianUser(row: {
  id: string;
  familyId: string;
  email: string;
  displayName: string;
}): GuardianUser {
  return {
    role: 'responsavel',
    id: row.id,
    familyId: row.familyId,
    email: row.email,
    name: row.displayName,
  };
}
