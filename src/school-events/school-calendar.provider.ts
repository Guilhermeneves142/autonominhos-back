import { Injectable } from '@nestjs/common';
import {
  addDays,
  daysBetween,
  type CivilDate,
} from '../common/time/civil-date.js';

export interface SchoolCalendarEntry {
  childId: string;
  /** Id no sistema de origem: é por ele que a sincronização reconhece o compromisso. */
  externalId: string;
  kind: 'exam' | 'assignment' | 'event';
  title: string;
  subject: string;
  date: CivilDate;
  time: string;
  /**
   * A escola cancelou. Precisa vir dito: um compromisso que só deixou de aparecer na resposta
   * continua na agenda (pode ser resposta parcial, ou algo que a origem não lista mais).
   */
  cancelled?: boolean;
}

/**
 * Porta da agenda escolar (ADR-0011). Quando a FIAP School abrir a API,
 * basta trocar o adaptador registrado no módulo.
 */
export abstract class SchoolCalendarProvider {
  abstract fetchEvents(
    childIds: string[],
    today: CivilDate,
  ): Promise<SchoolCalendarEntry[]>;
}

/** Segunda-feira qualquer, só para ancorar o calendário simulado. */
const ANCHOR = '2026-01-05';
const CYCLE_DAYS = 14;

/**
 * Integração simulada: um trabalho e uma prova a cada duas semanas, em dias fixos do calendário.
 * A data faz parte do id: o mesmo compromisso nunca muda de dia sozinho, e depois que ele passa
 * vem outro, com outro id.
 */
@Injectable()
export class FiapSchoolMockAdapter extends SchoolCalendarProvider {
  async fetchEvents(
    childIds: string[],
    today: CivilDate,
  ): Promise<SchoolCalendarEntry[]> {
    const assignmentDay = nextInCycle(today, 3);
    const examDay = nextInCycle(today, 9);
    return childIds.flatMap((childId) => [
      {
        childId,
        externalId: `fiap-mock-por-${assignmentDay}`,
        kind: 'assignment' as const,
        title: 'Trabalho de Português',
        subject: 'Leitura de fábulas',
        date: assignmentDay,
        time: '07:30',
      },
      {
        childId,
        externalId: `fiap-mock-geo-${examDay}`,
        kind: 'exam' as const,
        title: 'Prova de Geografia',
        subject: 'Relevo brasileiro',
        date: examDay,
        time: '08:00',
      },
    ]);
  }
}

/** Primeiro dia, de hoje em diante, que cai na posição `offset` do ciclo. */
function nextInCycle(today: CivilDate, offset: number): CivilDate {
  const wait = (offset - daysBetween(ANCHOR, today)) % CYCLE_DAYS;
  return addDays(today, (wait + CYCLE_DAYS) % CYCLE_DAYS);
}
