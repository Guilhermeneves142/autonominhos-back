import {
  addDays,
  daysBetween,
  eachDay,
  fromDbDate,
  todayIn,
  toDbDate,
  weekdayOf,
} from './civil-date.js';

describe('civil dates', () => {
  it('"today" depends on the family\'s time zone', () => {
    const now = new Date('2026-12-11T02:30:00Z'); // 23:30 on 10/12 in São Paulo
    expect(todayIn('America/Sao_Paulo', now)).toBe('2026-12-10');
    expect(todayIn('UTC', now)).toBe('2026-12-11');
  });

  it('a round trip through a @db.Date column does not change the day', () => {
    expect(fromDbDate(toDbDate('2026-12-31'))).toBe('2026-12-31');
  });

  it('weekday, addition and range', () => {
    expect(weekdayOf('2026-12-13')).toBe(0); // Sunday
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(eachDay('2026-12-30', '2027-01-01')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
  });
});
