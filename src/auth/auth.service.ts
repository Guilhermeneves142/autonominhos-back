import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  PasswordHasher,
  TokenService,
  type IssuedTokens,
  type TokenPair,
} from '@nestjs/authentication';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth.types.js';
import type { SignInInput, SignUpInput } from './auth.schemas.js';

export interface Session {
  user: AuthUser;
  tokens: IssuedTokens;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /** Cria a família e o primeiro responsável e já devolve a sessão. */
  async signUp(input: SignUpInput): Promise<Session> {
    const passwordHash = await this.hasher.hash(input.password);
    let user: AuthUser;
    try {
      // Insere e trata a violação de unicidade: consultar antes abriria uma corrida.
      user = await this.prisma.$transaction(async (tx) => {
        const family = await tx.family.create({ data: { name: input.familyName } });
        return tx.guardian.create({
          data: {
            familyId: family.id,
            email: input.email,
            passwordHash,
            displayName: input.displayName,
            preferences: { create: {} },
          },
          select: { id: true, familyId: true, email: true, displayName: true },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Já existe uma conta com esse e-mail.');
      }
      throw error;
    }
    return { user, tokens: await this.tokens.issue(user.id, { method: 'password' }) };
  }

  async signIn(input: SignInInput): Promise<Session> {
    const found = await this.prisma.guardian.findUnique({ where: { email: input.email } });
    // Sem conta, verify() confere um hash falso: o tempo não revela quais e-mails existem.
    const valid = await this.hasher.verify(input.password, found?.passwordHash);
    if (!valid || !found) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }
    if (this.hasher.needsRehash(found.passwordHash)) {
      await this.prisma.guardian.update({
        where: { id: found.id },
        data: { passwordHash: await this.hasher.hash(input.password) },
      });
    }
    const user: AuthUser = {
      id: found.id,
      familyId: found.familyId,
      email: found.email,
      displayName: found.displayName,
    };
    return { user, tokens: await this.tokens.issue(user.id, { method: 'password' }) };
  }

  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.refresh(refreshToken);
  }

  async signOut(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }
}
