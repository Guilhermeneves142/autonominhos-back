import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import type { TokenPairResponse } from '../auth/auth.responses.js';
import { AuthService } from '../auth/auth.service.js';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import {
  hashSecret,
  newInviteToken,
} from '../common/crypto/one-time-secret.js';
import { AppError } from '../common/errors/app-error.js';
import { Clock } from '../common/time/clock.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  inviteSelect,
  toInviteResponse,
  type CreatedInviteResponse,
  type InvitePreviewResponse,
  type InviteResponse,
} from './invites.responses.js';
import type {
  AcceptInviteInput,
  CreateInviteInput,
} from './invites.schemas.js';

export const INVITE_DAYS = 7;
const DAY_MS = 86_400_000;

/**
 * Convite de outro responsável (P05). Não há envio de e-mail: a API devolve o token uma vez e
 * quem convidou manda o link. Convite vencido, cancelado ou já usado responde igual (404).
 */
@Injectable()
export class InvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly auth: AuthService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
  ) {}

  async list(user: GuardianUser): Promise<{ items: InviteResponse[] }> {
    const rows = await this.prisma.familyInvite.findMany({
      where: { familyId: user.familyId, ...this.open() },
      select: inviteSelect,
      orderBy: { createdAt: 'desc' },
    });
    return { items: rows.map(toInviteResponse) };
  }

  /** Convidar o mesmo e-mail de novo gera outro link e cancela o anterior. */
  async create(
    user: GuardianUser,
    input: CreateInviteInput,
  ): Promise<CreatedInviteResponse> {
    const now = this.clock.now();
    const token = newInviteToken();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.guardian.findUnique({
        where: { email: input.email },
        select: { familyId: true },
      });
      if (existing) {
        throw AppError.conflict(
          'ALREADY_EXISTS',
          existing.familyId === user.familyId
            ? 'Essa pessoa já faz parte da família.'
            : 'Já existe uma conta com esse e-mail.',
        );
      }
      await tx.familyInvite.updateMany({
        where: {
          familyId: user.familyId,
          email: input.email,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      const invite = await tx.familyInvite.create({
        data: {
          familyId: user.familyId,
          email: input.email,
          tokenHash: hashSecret(token),
          invitedById: user.id,
          expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY_MS),
          createdAt: now,
        },
        select: inviteSelect,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'invite.created',
        summary: `Convidou ${input.email} como responsável`,
      });
      return { ...toInviteResponse(invite), token };
    });
  }

  /** Cancelar de novo não muda nada; convite já aceito não se cancela. */
  async revoke(user: GuardianUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const invite = await tx.familyInvite.findFirst({
        where: { id, familyId: user.familyId, acceptedAt: null },
        select: { email: true },
      });
      if (!invite) throw AppError.notFound('Convite não encontrado.');
      const { count } = await tx.familyInvite.updateMany({
        where: {
          id,
          familyId: user.familyId,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: this.clock.now() },
      });
      if (count === 0) return;
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'invite.revoked',
        summary: `Cancelou o convite de ${invite.email}`,
      });
    });
  }

  async lookup(token: string): Promise<InvitePreviewResponse> {
    const invite = await this.prisma.familyInvite.findFirst({
      where: { tokenHash: hashSecret(token), ...this.open() },
      select: {
        email: true,
        expiresAt: true,
        family: { select: { name: true } },
        invitedBy: { select: { displayName: true } },
      },
    });
    if (!invite) throw inviteGone();
    return {
      familyName: invite.family.name,
      email: invite.email,
      invitedByName: invite.invitedBy?.displayName ?? null,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  /** Cria a conta na família do convite e já devolve os tokens. O e-mail é sempre o do convite. */
  async accept(input: AcceptInviteInput): Promise<TokenPairResponse> {
    const tokenHash = hashSecret(input.token);
    // Confere antes de calcular o hash da senha, que é caro de propósito.
    await this.lookup(input.token);
    const passwordHash = await this.hasher.hash(input.password);
    try {
      const guardianId = await this.prisma.$transaction(async (tx) => {
        // Escrita condicional: de dois aceites simultâneos, só um passa.
        const { count } = await tx.familyInvite.updateMany({
          where: { tokenHash, ...this.open() },
          data: { acceptedAt: this.clock.now() },
        });
        if (count === 0) throw inviteGone();
        const { familyId, email } = await tx.familyInvite.findUniqueOrThrow({
          where: { tokenHash },
          select: { familyId: true, email: true },
        });
        // Antes de criar a conta: quem acabou de entrar não precisa ser avisado disso.
        await this.notifications.notify(tx, {
          familyId,
          kind: 'invite',
          title: `${input.displayName} entrou na família`,
          body: 'Agora vocês acompanham a rotina juntos.',
        });
        const guardian = await tx.guardian.create({
          data: {
            familyId,
            email,
            passwordHash,
            displayName: input.displayName,
            preferences: { create: {} },
          },
          select: { id: true },
        });
        await recordAudit(tx, {
          familyId,
          guardianId: guardian.id,
          action: 'invite.accepted',
          summary: 'Entrou na família como responsável',
        });
        return guardian.id;
      });
      return await this.auth.issueGuardianTokens(guardianId);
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

  private open() {
    return {
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: this.clock.now() },
    };
  }
}

function inviteGone(): AppError {
  return AppError.notFound(
    'Esse convite não vale mais. Peça um novo link para quem convidou você.',
  );
}
