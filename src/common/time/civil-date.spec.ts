import {
  addDays,
  daysBetween,
  eachDay,
  fromDbDate,
  timeIn,
  todayIn,
  toDbDate,
  weekdayOf,
} from './civil-date.js';

describe('datas civis', () => {
  it('"hoje" depende do fuso da família', () => {
    const now = new Date('2026-12-11T02:30:00Z'); // 23:30 de 10/12 em São Paulo
    expect(todayIn('America/Sao_Paulo', now)).toBe('2026-12-10');
    expect(todayIn('UTC', now)).toBe('2026-12-11');
    expect(timeIn('America/Sao_Paulo', now)).toBe('23:30');
  });

  it('ida e volta com a coluna @db.Date não muda o dia', () => {
    expect(fromDbDate(toDbDate('2026-12-31'))).toBe('2026-12-31');
  });

  it('dia da semana, soma e intervalo', () => {
    expect(weekdayOf('2026-12-13')).toBe(0); // domingo
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(eachDay('2026-12-30', '2027-01-01')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
  });
});
