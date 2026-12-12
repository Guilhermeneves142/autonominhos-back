import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { actorOf, assertSameChild, childScope } from '../common/auth/scope.js';
import { lockChild, type Tx } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import {
  daysBetween,
  fromDbDate,
  todayIn,
  toDbDate,
  type CivilDate,
} from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LedgerService } from '../points/ledger.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  compareOccurrences,
  occurrenceSelect,
  parseSteps,
  toOccurrenceResponse,
  type AgendaResponse,
  type OccurrenceResponse,
} from './tasks.responses.js';
import {
  decideTransition,
  defaultRange,
  invalidTransitionMessage,
  MAX_AGENDA_DAYS,
  planOccurrences,
  type TaskEvent,
} from './tasks.rules.js';
import type {
  AgendaQuery,
  FinishOccurrenceInput,
  UpdateOccurrenceInput,
} from './tasks.schemas.js';

/** Actions the child (or the guardian, on the shared device) performs on an occurrence. */
export type ChildAction = Extract<
  TaskEvent,
  'start' | 'pause' | 'resume' | 'finish' | 'retry'
>;

/**
 * Occurrences: agenda (on-demand generation) and state machine (docs/05-dominio.md).
 * Approve and send back live in the approvals module, which uses `decideTransition` and the LedgerService
 * the same way `finish` does here.
 */
@Injectable()
export class OccurrencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly ledger: LedgerService,
  ) {}

  /** A child's timeline over a range (default: today). */
  async agenda(
    user: AuthUser,
    childId: string,
    query: AgendaQuery,
  ): Promise<AgendaResponse> {
    assertSameChild(user, childId);
    const { today, timezone } = await familyToday(
      this.prisma,
      this.clock,
      user.familyId,
    );
    const { from, to } = defaultRange(today, query.from, query.to);
    if (daysBetween(from, to) >= MAX_AGENDA_DAYS) {
      throw AppError.badRequest(
        `Peça no máximo ${MAX_AGENDA_DAYS} dias de cada vez.`,
        [
          {
            path: 'to',
            message: `Intervalo maior que ${MAX_AGENDA_DAYS} dias`,
          },
        ],
      );
    }
    const child = await this.prisma.child.findFirst({
      where: { id: childId, familyId: user.familyId },
      select: { id: true },
    });
    if (!child) throw AppError.notFound('Criança não encontrada.');

    await this.sync(user.familyId, timezone, [childId], from, to, today);

    const rows = await this.prisma.taskOccurrence.findMany({
      where: {
        familyId: user.familyId,
        childId,
        date: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: occurrenceSelect,
    });
    return {
      today,
      timezone,
      items: rows.map(toOccurrenceResponse).sort(compareOccurrences),
    };
  }

  async get(user: AuthUser, id: string): Promise<OccurrenceResponse> {
    const row = await this.prisma.taskOccurrence.findFirst({
      where: { id, ...childScope(user) },
      select: occurrenceSelect,
    });
    if (!row) throw AppError.notFound('Tarefa não encontrada.');
    return toOccurrenceResponse(row);
  }

  /** Progress of the guided task and "I choose the order". Does not change the status. */
  async update(
    user: AuthUser,
    id: string,
    input: UpdateOccurrenceInput,
  ): Promise<OccurrenceResponse> {
    const current = await this.prisma.taskOccurrence.findFirst({
      where: { id, ...childScope(user) },
      select: { status: true, template: { select: { steps: true } } },
    });
    if (!current) throw AppError.notFound('Tarefa não encontrada.');
    if (current.status === 'completed' || current.status === 'missed') {
      throw AppError.conflict(
        'INVALID_TRANSITION',
        invalidTransitionMessage(current.status),
      );
    }
    if (input.completedSteps)
      assertKnownSteps(input.completedSteps, current.template.steps);
    // `status` in the where: if it changed in the meantime, nothing is written.
    const result = await this.prisma.taskOccurrence.updateMany({
      where: { id, familyId: user.familyId, status: current.status },
      data: input,
    });
    if (result.count === 0)
      throw AppError.conflict(
        'CONFLICT',
        'Essa tarefa mudou agora há pouco. Atualize a tela.',
      );
    return this.get(user, id);
  }

  /**
   * Applies a child's action. Idempotent: repeating an action that already happened answers 200
   * with no effect; a transition that does not exist = 409 INVALID_TRANSITION.
   * Finishing an `auto` task completes it right away and credits the points (only once, R4).
   */
  async act(
    user: AuthUser,
    id: string,
    action: ChildAction,
    input: FinishOccurrenceInput = {},
  ): Promise<OccurrenceResponse> {
    await this.prisma.$transaction(async (tx) => {
      const occurrence = await tx.taskOccurrence.findFirst({
        where: { id, ...childScope(user) },
        select: {
          id: true,
          familyId: true,
          childId: true,
          templateId: true,
          date: true,
          status: true,
          startedAt: true,
          family: { select: { timezone: true } },
          template: {
            select: {
              confirmationLevel: true,
              points: true,
              choiceGroupId: true,
              steps: true,
            },
          },
        },
      });
      if (!occurrence) throw AppError.notFound('Tarefa não encontrada.');

      const decision = decideTransition(
        occurrence.status,
        action,
        occurrence.template.confirmationLevel,
      );
      if (decision.kind === 'noop') return;
      if (decision.kind === 'invalid') {
        throw AppError.conflict(
          'INVALID_TRANSITION',
          invalidTransitionMessage(occurrence.status),
        );
      }

      const now = this.clock.now();
      const date = fromDbDate(occurrence.date);
      if (action === 'start') {
        if (date !== todayIn(occurrence.family.timezone, now)) {
          throw AppError.unprocessable(
            'NOT_TODAY',
            'Essa tarefa é de outro dia. Vamos ver as de hoje?',
          );
        }
        if (occurrence.template.choiceGroupId) {
          // Locks the child: two options of the block started at the same time do not both pass.
          await lockChild(tx, occurrence.familyId, occurrence.childId);
          await this.assertNoOtherChoice(
            tx,
            occurrence.familyId,
            occurrence.childId,
            occurrence.template.choiceGroupId,
            date,
            id,
          );
        }
      }
      if (action === 'finish' && input.completedSteps) {
        assertKnownSteps(input.completedSteps, occurrence.template.steps);
      }

      const data: Prisma.TaskOccurrenceUpdateManyMutationInput = {
        status: decision.to,
      };
      if (action === 'start' && !occurrence.startedAt) data.startedAt = now;
      if (action === 'finish') {
        if (input.completedSteps) data.completedSteps = input.completedSteps;
        if (input.evidencePath) data.evidencePath = input.evidencePath;
        data.submittedAt = now;
      }
      if (decision.to === 'completed') data.completedAt = now;

      const result = await tx.taskOccurrence.updateMany({
        where: { id, familyId: occurrence.familyId, status: decision.from },
        data,
      });
      if (result.count === 0)
        throw AppError.conflict(
          'CONFLICT',
          'Essa tarefa mudou agora há pouco. Atualize a tela.',
        );

      if (decision.to === 'completed') {
        // R4: refId = occurrence. Points only enter when it reaches "completed".
        await this.ledger.credit(tx, {
          familyId: occurrence.familyId,
          childId: occurrence.childId,
          amount: occurrence.template.points,
          reason: 'task',
          refId: occurrence.id,
          ...actorOf(user),
        });
      }
    });
    return this.get(user, id);
  }

  /**
   * Ensures the range's occurrences and closes the days that already ended (ADR-0020):
   * - creates the missing ones (the unique (template, child, day) ignores those that exist);
   * - a `scheduled` from a day before today becomes `missed` (end_day; no points, R10 does not punish).
   * Any agenda read may call it (so may the approvals module and the daily summary).
   */
  async sync(
    familyId: string,
    timezone: string,
    childIds: string[],
    from: CivilDate,
    to: CivilDate,
    today: CivilDate,
  ) {
    const templates = await this.prisma.taskTemplate.findMany({
      where: {
        familyId,
        archivedAt: null,
        assignments: { some: { childId: { in: childIds } } },
      },
      select: {
        id: true,
        weekdays: true,
        createdAt: true,
        assignments: {
          where: { childId: { in: childIds } },
          select: { childId: true },
        },
      },
    });
    const planned = planOccurrences(
      templates.map((t) => ({
        id: t.id,
        weekdays: t.weekdays,
        firstDay: todayIn(timezone, t.createdAt),
        childIds: t.assignments.map((a) => a.childId),
      })),
      from,
      to,
    );
    if (planned.length > 0) {
      await this.prisma.taskOccurrence.createMany({
        data: planned.map((p) => ({
          familyId,
          templateId: p.templateId,
          childId: p.childId,
          date: toDbDate(p.date),
        })),
        skipDuplicates: true,
      });
    }
    await this.prisma.taskOccurrence.updateMany({
      where: {
        familyId,
        childId: { in: childIds },
        status: 'scheduled',
        date: { lt: toDbDate(today) },
      },
      data: { status: 'missed' },
    });
  }

  /** R6: in the "Eu escolho" block, only one option leaves "scheduled" per day. */
  private async assertNoOtherChoice(
    tx: Tx,
    familyId: string,
    childId: string,
    choiceGroupId: string,
    date: CivilDate,
    exceptId: string,
  ): Promise<void> {
    const other = await tx.taskOccurrence.findFirst({
      where: {
        familyId,
        childId,
        date: toDbDate(date),
        id: { not: exceptId },
        status: { notIn: ['scheduled', 'missed'] },
        template: { choiceGroupId },
      },
      select: { id: true },
    });
    if (other) {
      throw AppError.unprocessable(
        'CHOICE_ALREADY_MADE',
        'Você já escolheu outra atividade desse bloco hoje.',
      );
    }
  }
}

function assertKnownSteps(completed: string[], steps: Prisma.JsonValue): void {
  const known = new Set(parseSteps(steps).map((s) => s.id));
  const unknown = completed.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw AppError.unprocessable(
      'BUSINESS_RULE',
      'Algumas etapas não fazem parte dessa tarefa.',
      unknown.map((id) => ({
        path: 'completedSteps',
        message: `Etapa desconhecida: ${id}`,
      })),
    );
  }
}
