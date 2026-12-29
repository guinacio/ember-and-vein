/**
 * Round 6 F8 (docs/04 §8.2 and §9.10): a guide can be finished in one sitting by a player who does what the advice line
 * says. The player is a script (`helpers/adviceSmith.ts`) at the real controller, forge and heat core, with real fires.
 *
 * Before, the same player following the same line got to 46 % of the Knife in 700 blows and 25 minutes: each line undid
 * the last. The guide, the stock and the hammer are as they were; only the advice changed, to the blow that trying them
 * all shows to help most.
 */
import { describe, expect, it } from 'vitest';
import { followAdvice } from './helpers/adviceSmith';

describe('the Knife is finished in one sitting by following the advice line', () => {
  it.each([
    ['a sure hand', {}],
    ['a hand 6 mm off', { aimErrorM: 0.006, seed: 7 }],
    ['another', { aimErrorM: 0.006, seed: 42 }],
    ['a hesitant one that heats hotter', { tipK: 1480, thinkS: 1.5 }],
  ] as const)('80 %% fit within 100 blows and 10 minutes: %s', (_who, how) => {
    const s = followAdvice('Knife', { untilFit: 0.8, maxMinutes: 15, ...how });
    expect(s.fit, s.lines.slice(-8).join('\n')).toBeGreaterThanOrEqual(0.8);
    expect(s.blows).toBeLessThanOrEqual(100);
    expect(s.minutes).toBeLessThan(10);
  });

  it('the Paddle too', () => {
    expect(followAdvice('Paddle', { untilFit: 0.8, maxMinutes: 15, aimErrorM: 0.006, seed: 7 }).fit).toBeGreaterThanOrEqual(0.8);
  });
});

describe('in a Journey, where a bar past the edge bends, the same player still gets there', () => {
  it.each([['Knife', 0.8], ['Wedge', 0.8], ['Pick', 0.8], ['Drill', 0.77]] as const)('%s', (pattern, least) => {
    const s = followAdvice(pattern, { journey: true, untilFit: least, maxMinutes: 10 });
    expect(s.fit, s.lines.slice(-8).join('\n')).toBeGreaterThanOrEqual(least);
    expect(s.blows).toBeLessThanOrEqual(100);
  });
});
