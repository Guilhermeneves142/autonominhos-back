/**
 * Civil dates ("YYYY-MM-DD") and local times ("HH:MM") in the family's time zone (ADR-0019).
 *
 * - `@db.Date` columns arrive from Prisma as a Date at midnight UTC: convert only with
 *   `toDbDate` / `fromDbDate`, never with local getDate()/getDay().
 * - "Today" depends on the family's time zone: `todayIn(family.timezone, clock.now())`.
 */

export type CivilDate = string;

/** "2026-12-11" → Date to write into a `@db.Date` column. */
export function toDbDate(date: CivilDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Date from a `@db.Date` column → "2026-12-11". */
export function fromDbDate(date: Date): CivilDate {
  return date.toISOString().slice(0, 10);
}

/** Civil day of an instant in an IANA time zone. */
export function todayIn(timezone: string, now: Date): CivilDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Day of the week (0 = Sunday) of a civil date. */
export function weekdayOf(date: CivilDate): number {
  return toDbDate(date).getUTCDay();
}

export function addDays(date: CivilDate, days: number): CivilDate {
  const d = toDbDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDbDate(d);
}

/** Days from `from` to `to`, inclusive. */
export function eachDay(from: CivilDate, to: CivilDate): CivilDate[] {
  const days: CivilDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

/** How many days between two dates (to - from). */
export function daysBetween(from: CivilDate, to: CivilDate): number {
  return Math.round(
    (toDbDate(to).getTime() - toDbDate(from).getTime()) / 86_400_000,
  );
}
