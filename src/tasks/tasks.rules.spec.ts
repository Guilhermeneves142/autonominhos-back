import {
  decideTransition,
  nextStatus,
  planOccurrences,
  TRANSITIONS,
} from './tasks.rules.js';

describe('occurrence state machine', () => {
  it('is the same table as @app/domain (docs/05-dominio.md)', () => {
    expect(TRANSITIONS).toEqual({
      scheduled: { start: 'in_progress', end_day: 'missed' },
      in_progress: { pause: 'paused', finish: 'submitted' },
      paused: { resume: 'in_progress' },
      submitted: { approve: 'completed', send_back: 'try_again' },
      try_again: { retry: 'in_progress' },
      completed: {},
      missed: {},
    });
  });

  it('finish depends on the confirmation level', () => {
    expect(nextStatus('in_progress', 'finish', 'auto')).toBe('completed');
    expect(nextStatus('in_progress', 'finish', 'photo')).toBe('submitted');
    expect(nextStatus('in_progress', 'finish', 'guardian')).toBe('submitted');
  });

  it('applies a valid transition', () => {
    expect(decideTransition('scheduled', 'start', 'auto')).toEqual({
      kind: 'apply',
      from: 'scheduled',
      to: 'in_progress',
    });
  });

  it('repeating the action is idempotent (double tap)', () => {
    expect(decideTransition('in_progress', 'start', 'auto')).toEqual({
      kind: 'noop',
    });
    expect(decideTransition('submitted', 'finish', 'photo')).toEqual({
      kind: 'noop',
    });
    expect(decideTransition('completed', 'finish', 'auto')).toEqual({
      kind: 'noop',
    });
    expect(decideTransition('paused', 'pause', 'auto')).toEqual({
      kind: 'noop',
    });
  });

  it('everything else is invalid', () => {
    expect(decideTransition('scheduled', 'finish', 'auto')).toEqual({
      kind: 'invalid',
    });
    expect(decideTransition('completed', 'start', 'auto')).toEqual({
      kind: 'invalid',
    });
    expect(decideTransition('missed', 'start', 'auto')).toEqual({
      kind: 'invalid',
    });
  });
});

describe('on-demand occurrences', () => {
  const template = {
    id: 't1',
    weekdays: [1, 3],
    firstDay: '2026-12-08',
    childIds: ['c1', 'c2'],
  };

  it("generates only on the template's weekdays, for each child", () => {
    // 07/12/2026 is a Monday; 09/12 is a Wednesday.
    const planned = planOccurrences([template], '2026-12-07', '2026-12-13');
    expect(planned).toEqual([
      { templateId: 't1', childId: 'c1', date: '2026-12-09' },
      { templateId: 't1', childId: 'c2', date: '2026-12-09' },
    ]);
  });

  it('does not generate before the day the template was created', () => {
    expect(planOccurrences([template], '2026-12-07', '2026-12-07')).toEqual([]);
  });
});
