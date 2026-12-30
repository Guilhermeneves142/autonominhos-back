import {
  achievements,
  mondayOf,
  weekStats,
  type JourneyFacts,
  type WeekOccurrence,
} from './progress.rules.js';

const MONDAY = '2026-12-07';
const WEDNESDAY = '2026-12-09';
const occurrence = (
  status: WeekOccurrence['status'],
  extra: Partial<WeekOccurrence> = {},
): WeekOccurrence => ({
  date: WEDNESDAY,
  status,
  choiceGroupId: null,
  ...extra,
});

describe('semana', () => {
  it('começa na segunda, inclusive quando hoje é domingo', () => {
    expect(mondayOf('2026-12-13')).toBe(MONDAY);
    expect(mondayOf(MONDAY)).toBe(MONDAY);
  });

  it('separa feitas, aguardando e pendentes, sem contar o que não aconteceu', () => {
    const days = weekStats(
      [
        occurrence('completed'),
        occurrence('submitted'),
        occurrence('try_again'),
        occurrence('scheduled'),
        occurrence('missed'),
      ],
      MONDAY,
      WEDNESDAY,
    );
    expect(days).toHaveLength(7);
    expect(days[2]).toEqual({
      date: WEDNESDAY,
      done: 1,
      waiting: 1,
      pending: 2,
      total: 4,
    });
  });

  it('dia que ainda não chegou entra no total, mas não como pendente', () => {
    const [, , , thursday] = weekStats(
      [occurrence('scheduled', { date: '2026-12-10' })],
      MONDAY,
      WEDNESDAY,
    );
    expect(thursday).toMatchObject({ pending: 0, total: 1 });
  });

  it('bloco "Eu escolho" conta como uma tarefa só (R6)', () => {
    const group = { choiceGroupId: 'g1' };
    const open = weekStats(
      [occurrence('scheduled', group), occurrence('scheduled', group)],
      MONDAY,
      WEDNESDAY,
    )[2];
    expect(open).toMatchObject({ pending: 1, total: 1 });
    const chosen = weekStats(
      [occurrence('completed', group), occurrence('scheduled', group)],
      MONDAY,
      WEDNESDAY,
    )[2];
    expect(chosen).toMatchObject({ done: 1, pending: 0, total: 1 });
  });
});

describe('conquistas', () => {
  const nothing: JourneyFacts = {
    completedByDay: [],
    xp: [0, 0],
    helpRequests: 0,
    redemptions: 0,
  };
  const earned = (facts: Partial<JourneyFacts>) =>
    achievements({ ...nothing, ...facts })
      .filter((a) => a.earned)
      .map((a) => a.code);

  it('quem está começando ainda não tem nenhuma', () => {
    expect(earned({})).toEqual([]);
  });

  it('dez tarefas numa semana antiga continuam valendo; espalhadas, não', () => {
    expect(
      earned({
        completedByDay: [
          { date: '2026-10-05', count: 6 },
          { date: '2026-10-11', count: 4 },
        ],
      }),
    ).toEqual(['first_task', 'ten_in_a_week']);
    expect(
      earned({
        completedByDay: [
          { date: '2026-10-11', count: 6 }, // domingo
          { date: '2026-10-12', count: 4 }, // segunda seguinte
        ],
      }),
    ).toEqual(['first_task']);
  });

  it('níveis, ajuda e primeira troca', () => {
    expect(earned({ xp: [3, 15] })).toEqual(['self_reliant']);
    expect(earned({ xp: [30] })).toEqual(['self_reliant', 'teaches_others']);
    expect(earned({ helpRequests: 1, redemptions: 1 })).toEqual([
      'asked_for_help',
      'first_experience',
    ]);
  });
});
