import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { familyScope } from '../common/auth/scope.js';
import type { Tx } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import {
  cursorWhere,
  toPage,
  type Page,
  type PageQuery,
} from '../common/http/pagination.js';
import { Clock } from '../common/time/clock.js';
import type { Prisma } from '../generated/prisma/client.js';
import { CompletionService } from '../points/completion.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  occurrenceSelect,
  toOccurrenceResponse,
  type OccurrenceResponse,
} from '../tasks/tasks.responses.js';
import {
  decideTransition,
  invalidTransitionMessage,
} from '../tasks/tasks.rules.js';
import {
  approvalSelect,
  toApprovalResponse,
  type ApprovalResponse,
} from './approvals.responses.js';
import type { ApproveInput, SendBackInput } from './approvals.schemas.js';

const reviewSelect = {
  id: true,
  familyId: true,
  childId: true,
  status: true,
  child: { select: { name: true } },
  template: {
    select: {
      title: true,
      points: true,
      confirmationLevel: true,
      skill: { select: { id: true, name: true } },
    },
  },
} as const satisfies Prisma.TaskOccurrenceSelect;
type Review = Prisma.TaskOccurrenceGetPayload<{ select: typeof reviewSelect }>;

/** Fila de confirmação (P02): aprovar, devolver com recado e histórico. Só responsáveis. */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly completion: CompletionService,
  ) {}

  /** Tudo o que espera confirmação, de qualquer dia: a que espera há mais tempo vem primeiro. */
  async pending(user: GuardianUser): Promise<{ items: OccurrenceResponse[] }> {
    const rows = await this.prisma.taskOccurrence.findMany({
      where: { ...familyScope(user), status: 'submitted' },
      select: occurrenceSelect,
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    });
    return { items: rows.map(toOccurrenceResponse) };
  }

  async history(
    user: GuardianUser,
    page: PageQuery,
  ): Promise<Page<ApprovalResponse>> {
    const rows = await this.prisma.approval.findMany({
      where: { ...familyScope(user), ...cursorWhere(page) },
      select: approvalSelect,
      orderBy: { id: 'desc' },
      take: page.limit + 1,
    });
    return toPage(rows, page.limit, toApprovalResponse);
  }

  /**
   * Aprova uma ou várias. Tudo ou nada: se uma delas não puder ser aprovada, nenhuma muda.
   * A que já estava aprovada (duplo toque, outro responsável) não faz nada de novo (R4).
   */
  async approve(
    user: GuardianUser,
    input: ApproveInput,
  ): Promise<{ items: OccurrenceResponse[] }> {
    // Sempre na mesma ordem: dois lotes ao mesmo tempo esperam um pelo outro, sem travar.
    const ids = [...input.occurrenceIds].sort((a, b) => (a < b ? -1 : 1));
    await this.prisma.$transaction(
      async (tx) => {
        const approved: Review[] = [];
        for (const id of ids) {
          const occurrence = await this.review(tx, user, id, 'approve');
          if (!occurrence) continue;
          await this.completion.complete(tx, user, {
            id: occurrence.id,
            familyId: occurrence.familyId,
            childId: occurrence.childId,
            childName: occurrence.child.name,
            points: occurrence.template.points,
            skill: occurrence.template.skill,
          });
          approved.push(occurrence);
        }
        if (approved.length === 0) return;
        const [first] = approved;
        await recordAudit(tx, {
          familyId: user.familyId,
          guardianId: user.id,
          action: approved.length > 1 ? 'approval.batch' : 'approval.approved',
          summary:
            approved.length > 1
              ? `Aprovou ${approved.length} tarefas em lote`
              : `Aprovou "${first.template.title}" (${first.child.name})`,
        });
      },
      { timeout: 15_000 },
    );
    const rows = await this.prisma.taskOccurrence.findMany({
      where: { id: { in: ids }, ...familyScope(user) },
      select: occurrenceSelect,
      orderBy: { id: 'asc' },
    });
    return { items: rows.map(toOccurrenceResponse) };
  }

  /** Devolve com um recado. Nunca tira pontos (ADR-0010). */
  async sendBack(
    user: GuardianUser,
    id: string,
    input: SendBackInput,
  ): Promise<OccurrenceResponse> {
    await this.prisma.$transaction(async (tx) => {
      const occurrence = await this.review(
        tx,
        user,
        id,
        'send_back',
        input.note,
      );
      if (!occurrence) return;
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'approval.sent_back',
        summary: `Pediu para tentar de novo "${occurrence.template.title}" (${occurrence.child.name})`,
      });
    });
    const row = await this.prisma.taskOccurrence.findFirstOrThrow({
      where: { id, ...familyScope(user) },
      select: occurrenceSelect,
    });
    return toOccurrenceResponse(row);
  }

  /** Muda o estado e grava quem decidiu (R3). Devolve null se a decisão já tinha sido tomada. */
  private async review(
    tx: Tx,
    user: GuardianUser,
    id: string,
    event: 'approve' | 'send_back',
    note?: string,
  ): Promise<Review | null> {
    const find = async () => {
      const row = await tx.taskOccurrence.findFirst({
        where: { id, ...familyScope(user) },
        select: reviewSelect,
      });
      if (!row) throw AppError.notFound('Tarefa não encontrada.');
      return row;
    };
    const occurrence = await find();
    const decision = decide(occurrence, event);
    if (decision.kind === 'noop') return null;

    const now = this.clock.now();
    const result = await tx.taskOccurrence.updateMany({
      // `status` no where: se outro responsável decidiu no meio do caminho, nada é gravado.
      where: { id, familyId: user.familyId, status: decision.from },
      data:
        event === 'approve'
          ? { status: decision.to, completedAt: now, note: null }
          : { status: decision.to, note },
    });
    if (result.count === 0) {
      if (decide(await find(), event).kind === 'noop') return null;
      throw AppError.conflict(
        'CONFLICT',
        'Essa tarefa mudou agora há pouco. Atualize a tela.',
      );
    }
    await tx.approval.create({
      data: {
        familyId: user.familyId,
        occurrenceId: id,
        guardianId: user.id,
        decision: event === 'approve' ? 'approved' : 'try_again',
        note: note ?? null,
        createdAt: now,
      },
    });
    return occurrence;
  }
}

function decide(occurrence: Review, event: 'approve' | 'send_back') {
  const decision = decideTransition(
    occurrence.status,
    event,
    occurrence.template.confirmationLevel,
  );
  if (decision.kind === 'invalid') {
    throw AppError.conflict(
      'INVALID_TRANSITION',
      invalidTransitionMessage(occurrence.status),
    );
  }
  return decision;
}
