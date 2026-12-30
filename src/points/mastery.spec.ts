import { MASTERY_LEVELS, masteryLevel } from './mastery.js';

describe('níveis de domínio (R9)', () => {
  it('os limiares são os mesmos do @app/domain', () => {
    expect(MASTERY_LEVELS.map((l) => l.min)).toEqual([0, 5, 15, 30]);
  });

  it('sobe exatamente no limiar', () => {
    expect([0, 4, 5, 14, 15, 29, 30, 99].map(masteryLevel)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
  });
});
