import { AppError } from '../errors/app-error.js';
import type { Db } from '../db/tx.js';
import type { Clock } from './clock.js';
import { todayIn, type CivilDate } from './civil-date.js';

/** "Today" in the family's time zone (civil day rule, ADR-0019). */
export async function familyToday(
  db: Db,
  clock: Clock,
  familyId: string,
): Promise<{ today: CivilDate; timezone: string; now: Date }> {
  const family = await db.family.findUnique({
    where: { id: familyId },
    select: { timezone: true },
  });
  if (!family) throw AppError.notFound('Família não encontrada.');
  const now = clock.now();
  return {
    today: todayIn(family.timezone, now),
    timezone: family.timezone,
    now,
  };
}
