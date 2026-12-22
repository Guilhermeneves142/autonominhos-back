/**
 * Datas civis ("YYYY-MM-DD") e horários locais ("HH:MM") no fuso da família (ADR-0019).
 *
 * - Colunas `@db.Date` chegam do Prisma como Date à meia-noite UTC: converta só com
 *   `toDbDate` / `fromDbDate`, nunca com getDate()/getDay() locais.
 * - "Hoje" depende do fuso da família: `todayIn(family.timezone, clock.now())`.
 */

export type CivilDate = string;

/** "2026-12-11" → Date para gravar numa coluna `@db.Date`. */
export function toDbDate(date: CivilDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Date de uma coluna `@db.Date` → "2026-12-11". */
export function fromDbDate(date: Date): CivilDate {
  return date.toISOString().slice(0, 10);
}

/** Dia civil de um instante num fuso IANA. */
export function todayIn(timezone: string, now: Date): CivilDate {
  // en-CA formata como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Hora (0 a 23) de um instante num fuso IANA. */
export function hourIn(timezone: string, now: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(hour);
}

/** Horário "HH:MM" de um instante num fuso IANA. */
export function timeIn(timezone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/** Dia da semana (0 = domingo) de uma data civil. */
export function weekdayOf(date: CivilDate): number {
  return toDbDate(date).getUTCDay();
}

export function addDays(date: CivilDate, days: number): CivilDate {
  const d = toDbDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDbDate(d);
}

/** Dias de `from` a `to`, inclusive. */
export function eachDay(from: CivilDate, to: CivilDate): CivilDate[] {
  const days: CivilDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

/** Quantos dias entre duas datas (to - from). */
export function daysBetween(from: CivilDate, to: CivilDate): number {
  return Math.round(
    (toDbDate(to).getTime() - toDbDate(from).getTime()) / 86_400_000,
  );
}
