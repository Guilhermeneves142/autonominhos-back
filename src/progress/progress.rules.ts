/** Contas puras do painel da semana (P01) e do "Meu progresso" (C05). Sem Nest, sem banco. */
import {
  addDays,
  eachDay,
  weekdayOf,
  type CivilDate,
} from '../common/time/civil-date.js';
import type { TaskStatus } from '../generated/prisma/client.js';
import {
  masteryLevel,
  SELF_RELIANT,
  TEACHES_OTHERS,
} from '../points/mastery.js';

/** Segunda-feira da semana do dia. */
export function mondayOf(date: CivilDate): CivilDate {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export interface WeekOccurrence {
  date: CivilDate;
  status: TaskStatus;
  choiceGroupId: string | null;
}

export interface DayStats {
  date: CivilDate;
  done: number;
  waiting: number;
  pending: number;
  total: number;
}

/**
 * Tarefas por dia. O que não aconteceu (`missed`) não entra na conta: não é dívida (ADR-0010).
 * Um bloco "Eu escolho" vale uma tarefa só: a escolhida, ou uma enquanto não há escolha (R6).
 */
export function weekStats(
  occurrences: WeekOccurrence[],
  monday: CivilDate,
  today: CivilDate,
): DayStats[] {
  return eachDay(monday, addDays(monday, 6)).map((date) => {
    const day = countChoicesOnce(
      occurrences.filter((o) => o.date === date && o.status !== 'missed'),
    );
    const done = day.filter((o) => o.status === 'completed').length;
    const waiting = day.filter((o) => o.status === 'submitted').length;
    return {
      date,
      done,
      waiting,
      pending: date <= today ? day.length - done - waiting : 0,
      total: day.length,
    };
  });
}

function countChoicesOnce(day: WeekOccurrence[]): WeekOccurrence[] {
  const chosen = new Set(
    day.filter((o) => o.status !== 'scheduled').map((o) => o.choiceGroupId),
  );
  const counted = new Set<string>();
  return day.filter((o) => {
    if (!o.choiceGroupId || o.status !== 'scheduled') return true;
    if (chosen.has(o.choiceGroupId) || counted.has(o.choiceGroupId))
      return false;
    counted.add(o.choiceGroupId);
    return true;
  });
}

export const ACHIEVEMENT_CODES = [
  /** Concluiu a primeira tarefa. */
  'first_task',
  /** Concluiu 10 tarefas numa mesma semana. */
  'ten_in_a_week',
  /** Chegou a "Consigo sozinho" em uma habilidade. */
  'self_reliant',
  /** Pediu ajuda quando precisou. */
  'asked_for_help',
  /** Trocou pontos por um momento em família. */
  'first_experience',
  /** Chegou a "Ensino os outros" em uma habilidade. */
  'teaches_others',
] as const;
export type AchievementCode = (typeof ACHIEVEMENT_CODES)[number];

export interface JourneyFacts {
  /** Tarefas concluídas por dia, a vida toda. */
  completedByDay: { date: CivilDate; count: number }[];
  /** XP de cada habilidade. */
  xp: number[];
  helpRequests: number;
  redemptions: number;
}

/**
 * Conquistas são calculadas do histórico, que só cresce: uma vez conquistada, não se perde.
 * Por isso contam a jornada toda, e não a semana atual.
 */
export function achievements(
  facts: JourneyFacts,
): { code: AchievementCode; earned: boolean }[] {
  const byWeek = new Map<CivilDate, number>();
  for (const { date, count } of facts.completedByDay) {
    const week = mondayOf(date);
    byWeek.set(week, (byWeek.get(week) ?? 0) + count);
  }
  const bestLevel = Math.max(0, ...facts.xp.map(masteryLevel));
  const earned: Record<AchievementCode, boolean> = {
    first_task: byWeek.size > 0,
    ten_in_a_week: [...byWeek.values()].some((count) => count >= 10),
    self_reliant: bestLevel >= SELF_RELIANT,
    asked_for_help: facts.helpRequests > 0,
    first_experience: facts.redemptions > 0,
    teaches_others: bestLevel >= TEACHES_OTHERS,
  };
  return ACHIEVEMENT_CODES.map((code) => ({ code, earned: earned[code] }));
}
