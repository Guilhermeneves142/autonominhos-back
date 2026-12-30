import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { childScope, familyScope } from '../common/auth/scope.js';
import { lockChild } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import { cursorWhere, toPage, type Page } from '../common/http/pagination.js';
import { Clock } from '../common/time/clock.js';
import type { TaskStatus } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { invalidTransitionMessage } from '../tasks/tasks.rules.js';
import {
  helpRequestSelect,
  toHelpRequestResponse,
  type HelpRequestResponse,
} from './help-requests.responses.js';
import type { ListHelpRequestsQuery } from './help-requests.schemas.js';

/** Dá para pedir ajuda enquanto a tarefa ainda está com a criança. */
const CAN_ASK: TaskStatus[] = [
  'scheduled',
  'in_progress',
  'paused',
  'try_again',
];

/** "Preciso de ajuda" (C07): só avisa. Não muda a tarefa nem os pontos (ADR-0010). */
@Injectable()
export class HelpRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
  ) {}

  /** Pedir de novo enquanto ninguém respondeu devolve o mesmo pedido, sem novo aviso. */
  async ask(
    user: AuthUser,
    occurrenceId: string,
  ): Promise<HelpRequestResponse> {
    return this.prisma.$transaction(async (tx) => {
      const occurrence = await tx.taskOccurrence.findFirst({
        where: { id: occurrenceId, ...childScope(user) },
        select: {
          familyId: true,
          childId: true,
          status: true,
          child: { select: { name: true } },
          template: { select: { title: true } },
        },
      });
      if (!occurrence) throw AppError.notFound('Tarefa não encontrada.');
      const { familyId, childId } = occurrence;
      await lockChild(tx, familyId, childId); // dois toques ao mesmo tempo = um pedido
      const open = await tx.helpRequest.findFirst({
        where: { familyId, occurrenceId, acknowledgedAt: null },
        select: helpRequestSelect,
      });
      if (open) return toHelpRequestResponse(open);
      if (!CAN_ASK.includes(occurrence.status)) {
        throw AppError.conflict(
          'INVALID_TRANSITION',
          invalidTransitionMessage(occurrence.status),
        );
      }
      const created = await tx.helpRequest.create({
        data: {
          familyId,
          occurrenceId,
          childId,
          createdAt: this.clock.now(),
        },
        select: helpRequestSelect,
      });
      await this.notifications.notify(tx, {
        familyId,
        childId,
        kind: 'help',
        title: `${occurrence.child.name} pediu ajuda`,
        body: `Em "${occurrence.template.title}". Sem pressa: é só um aviso.`,
        refId: occurrenceId,
      });
      return toHelpRequestResponse(created);
    });
  }

  async list(
    user: AuthUser,
    query: ListHelpRequestsQuery,
  ): Promise<Page<HelpRequestResponse>> {
    const rows = await this.prisma.helpRequest.findMany({
      where: {
        ...childScope(user),
        ...cursorWhere(query),
        ...(query.occurrenceId ? { occurrenceId: query.occurrenceId } : {}),
        ...(query.open === undefined
          ? {}
          : { acknowledgedAt: query.open ? null : { not: null } }),
      },
      select: helpRequestSelect,
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    return toPage(rows, query.limit, toHelpRequestResponse);
  }

  /** "Estou indo". O primeiro que responde fica registrado; repetir não muda nada. */
  async acknowledge(
    user: GuardianUser,
    id: string,
  ): Promise<HelpRequestResponse> {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.helpRequest.updateMany({
        where: { id, ...familyScope(user), acknowledgedAt: null },
        data: { acknowledgedAt: this.clock.now(), acknowledgedById: user.id },
      });
      const row = await tx.helpRequest.findFirst({
        where: { id, ...familyScope(user) },
        select: { ...helpRequestSelect, child: { select: { name: true } } },
      });
      if (!row) throw AppError.notFound('Pedido de ajuda não encontrado.');
      const { child, ...helpRequest } = row;
      if (result.count === 1) {
        await recordAudit(tx, {
          familyId: user.familyId,
          guardianId: user.id,
          action: 'help.acknowledged',
          summary: `Respondeu ao pedido de ajuda de ${child.name} em "${row.occurrence.template.title}"`,
        });
      }
      return toHelpRequestResponse(helpRequest);
    });
  }
}
