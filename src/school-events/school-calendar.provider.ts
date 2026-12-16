import { Injectable } from '@nestjs/common';
import { addDays, type CivilDate } from '../common/time/civil-date.js';

export interface SchoolCalendarEntry {
  childId: string;
  /** Id no sistema de origem: a sincronização não duplica. */
  externalId: string;
  kind: 'exam' | 'assignment' | 'event';
  title: string;
  subject: string;
  date: CivilDate;
  time: string;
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

/** Integração simulada: dois compromissos fixos por criança. */
@Injectable()
export class FiapSchoolMockAdapter extends SchoolCalendarProvider {
  async fetchEvents(
    childIds: string[],
    today: CivilDate,
  ): Promise<SchoolCalendarEntry[]> {
    return childIds.flatMap((childId) => [
      {
        childId,
        externalId: 'fiap-mock-por-001',
        kind: 'assignment' as const,
        title: 'Trabalho de Português',
        subject: 'Leitura de fábulas',
        date: addDays(today, 3),
        time: '07:30',
      },
      {
        childId,
        externalId: 'fiap-mock-geo-002',
        kind: 'exam' as const,
        title: 'Prova de Geografia',
        subject: 'Relevo brasileiro',
        date: addDays(today, 5),
        time: '08:00',
      },
    ]);
  }
}
