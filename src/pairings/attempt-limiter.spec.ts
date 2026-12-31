import { FixedClock } from '../common/time/clock.js';
import { AttemptLimiter, MAX_FAILURES } from './attempt-limiter.js';

describe('AttemptLimiter', () => {
  it('bloqueia o endereço depois do limite de erros e libera quando a janela passa', () => {
    const clock = new FixedClock('2026-12-28T12:00:00Z');
    const limiter = new AttemptLimiter(clock);
    for (let i = 0; i < MAX_FAILURES; i++) {
      expect(() => limiter.take('a')).not.toThrow();
    }
    expect(() => limiter.take('a')).toThrow(/muitas tentativas/);
    expect(() => limiter.take('b')).not.toThrow();

    clock.set('2026-12-28T12:10:00Z');
    expect(() => limiter.take('a')).not.toThrow();
  });

  it('o acerto devolve a tentativa', () => {
    const limiter = new AttemptLimiter(new FixedClock('2026-12-28T12:00:00Z'));
    for (let i = 0; i < MAX_FAILURES * 2; i++) {
      expect(() => limiter.take('a')).not.toThrow();
      limiter.giveBack('a');
    }
  });
});
