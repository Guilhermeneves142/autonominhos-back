/**
 * Pure task rules (no Nest, no database): easy to test and to review.
 *
 * The transition table is a COPY of `packages/domain/src/rules.ts` from autonominhos-front
 * (docs/05-dominio.md, "Máquina de estados da ocorrência"). Changed there, change here:
 * the `tasks.rules.spec.ts` test pins the table so any divergence shows up.
 */
import type {
  ConfirmationLevel,
  TaskStatus,
} from '../generated/prisma/client.js';
import {
  eachDay,
  weekdayOf,
  type CivilDate,
} from '../common/time/civil-date.js';

export type TaskEvent =
  | 'start'
  | 'pause'
  | 'resume'
  | 'finish'
  | 'approve'
  | 'send_back'
  | 'retry'
  | 'end_day';

export const TRANSITIONS: Record<
  TaskStatus,
  Partial<Record<TaskEvent, TaskStatus>>
> = {
  scheduled: { start: 'in_progress', end_day: 'missed' },
  in_progress: { pause: 'paused', finish: 'submitted' },
  paused: { resume: 'in_progress' },
  submitted: { approve: 'completed', send_back: 'try_again' },
  try_again: { retry: 'in_progress' },
  completed: {},
  missed: {},
};

/** Where the event leads, from any state that accepts it (used for idempotency). */
function targetsOf(
  event: TaskEvent,
  confirmation: ConfirmationLevel,
): TaskStatus[] {
  const targets = new Set<TaskStatus>();
  for (const from of Object.keys(TRANSITIONS) as TaskStatus[]) {
    const to = nextStatus(from, event, confirmation);
    if (to) targets.add(to);
  }
  return [...targets];
}

/**
 * Next state, or null if the transition does not exist.
 * "finish" depends on the confirmation level: auto → completed right away; photo/guardian → submitted.
 */
export function nextStatus(
  from: TaskStatus,
  event: TaskEvent,
  confirmation: ConfirmationLevel,
): TaskStatus | null {
  if (from === 'in_progress' && event === 'finish' && confirmation === 'auto')
    return 'completed';
  return TRANSITIONS[from][event] ?? null;
}

export type TransitionDecision =
  | { kind: 'apply'; from: TaskStatus; to: TaskStatus }
  /** The action already happened (double tap, resend): answers 200 with no effect. */
  | { kind: 'noop' }
  | { kind: 'invalid' };

/**
 * Decides what to do with an action (ADR-0019, idempotency):
 * - valid transition → apply it;
 * - the current state is already the action's target → nothing to do (200);
 * - anything else → invalid (409 INVALID_TRANSITION).
 */
export function decideTransition(
  current: TaskStatus,
  event: TaskEvent,
  confirmation: ConfirmationLevel,
): TransitionDecision {
  const to = nextStatus(current, event, confirmation);
  if (to) return { kind: 'apply', from: current, to };
  if (targetsOf(event, confirmation).includes(current)) return { kind: 'noop' };
  return { kind: 'invalid' };
}

/** Gentle message for an invalid transition (the app shows it to the child). */
export function invalidTransitionMessage(current: TaskStatus): string {
  const byStatus: Record<TaskStatus, string> = {
    scheduled: 'Essa tarefa ainda não começou.',
    in_progress: 'Essa tarefa já está acontecendo.',
    paused: 'Essa tarefa está pausada. Que tal retomar?',
    submitted: 'Essa tarefa já foi enviada e está esperando um responsável.',
    try_again: 'Essa tarefa voltou com um recado: dá para tentar de novo.',
    completed: 'Essa tarefa já foi concluída. Muito bem!',
    missed: 'Esse dia já passou. Amanhã tem outra chance.',
  };
  return byStatus[current];
}

// ---------- On-demand occurrences (ADR-0020) ----------

export interface PlannableTemplate {
  id: string;
  weekdays: number[];
  /** Day (in the family's time zone) the template was created: it generates no occurrence before it. */
  firstDay: CivilDate;
  childIds: string[];
}

export interface PlannedOccurrence {
  templateId: string;
  childId: string;
  date: CivilDate;
}

/** Maximum days in an agenda query (avoids generating months of rows by mistake). */
export const MAX_AGENDA_DAYS = 31;

/** Which occurrences should exist in the range (the database ignores those that already exist). */
export function planOccurrences(
  templates: PlannableTemplate[],
  from: CivilDate,
  to: CivilDate,
): PlannedOccurrence[] {
  const days = eachDay(from, to);
  const planned: PlannedOccurrence[] = [];
  for (const template of templates) {
    for (const date of days) {
      if (
        date < template.firstDay ||
        !template.weekdays.includes(weekdayOf(date))
      )
        continue;
      for (const childId of template.childIds)
        planned.push({ templateId: template.id, childId, date });
    }
  }
  return planned;
}

/** Default agenda range: today only. */
export function defaultRange(
  today: CivilDate,
  from?: CivilDate,
  to?: CivilDate,
): { from: CivilDate; to: CivilDate } {
  const start = from ?? today;
  return { from: start, to: to ?? (from ? start : today) };
}
