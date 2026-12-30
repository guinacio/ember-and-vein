/**
 * Round 6 F8 (docs/04 §8.2 and §9.10): a guide can be finished in one sitting by a player who does what the advice line
 * says. The player is a script (`helpers/adviceSmith.ts`) at the real controller, forge and heat core, with real fires.
 *
 * Before, the same player following the same line got to 46 % of the Knife in 700 blows and 25 minutes: each line undid
 * the last. The guide, the stock and the hammer are as they were; only the advice changed, to the blow that trying them
 * all shows to help most.
 *
 * The first version of that sent a hand that does not land on the millimetre round in circles (review of round 6, findings
 * 11, 12 and 17): two lines in turn for 138 lines, "Nothing under the bar" for 286, and the Short sword stopped at half. So
 * every guide is played with such a hand, and what the player reads is counted too.
 */
import { describe, expect, it } from 'vitest';
import type { Pattern } from '../src/contracts/billet';
import { AS_NEAR_AS_IT_GETS } from '../src/game/guidance';
import { followAdvice, type Sitting } from './helpers/adviceSmith';

/** A line as read, without the spot it was read at. */
const parts = (line: string) => /^(\d+) @\d+ (.*)$/.exec(line)!.slice(1) as [string, string];

/** The most lines in a row, with no blow between them, that say `what` ... */
function longest(lines: readonly string[], what: (k: number) => boolean): number {
  let run = 0, most = 0;
  for (let k = 0; k < lines.length; k++) most = Math.max(most, run = what(k) ? run + 1 : 0);
  return most;
}
/** ... or what the line before last said: the same line again and again, or two in turn. */
const circling = ({ lines }: Sitting) => longest(lines, (k) => k >= 2 && lines[k - 2] !== undefined
  && parts(lines[k]!).join() === parts(lines[k - 2]!).join());

function readsTrue(s: Sitting) {
  expect(circling(s), s.lines.join('\n')).toBeLessThanOrEqual(6);
  expect(s.contradicted, 'frames that called a bar on the anvil held up').toBe(0);
  expect(longest(s.lines, (k) => /Nothing under/.test(s.lines[k]!)), s.lines.join('\n')).toBeLessThanOrEqual(3);
}

describe('a guide is finished in one sitting by following the advice line', () => {
  it.each([
    ['a sure hand', {}],
    ['a hesitant one that heats hotter', { tipK: 1480, thinkS: 1.5 }],
  ] as const)('the Knife to a fit of 0.8 within 100 blows and 10 minutes: %s', (_who, how) => {
    const s = followAdvice('Knife', { untilFit: 0.8, maxMinutes: 15, ...how });
    expect(s.fit, s.lines.slice(-8).join('\n')).toBeGreaterThanOrEqual(0.8);
    expect(s.blows).toBeLessThanOrEqual(100);
    expect(s.minutes).toBeLessThan(10);
    readsTrue(s);
  });

  const most: [Pattern, number, number][] = [['Knife', 75, 6], ['Spatula', 60, 5], ['Paddle', 40, 5], ['Short sword', 100, 8]];
  it.each(most.flatMap(([guide, blows, minutes]) => [7, 42, 123].map((seed) => [guide, blows, minutes, seed] as const)))(
    'the %s to a fit of 0.8 within %i blows and %i minutes, with a hand up to 6 mm off (seed %i)', (guide, blows, minutes, seed) => {
      const s = followAdvice(guide, { untilFit: 0.8, maxMinutes: 15, aimErrorM: 0.006, seed });
      expect(s.fit, s.lines.slice(-8).join('\n')).toBeGreaterThanOrEqual(0.8);
      expect(s.blows).toBeLessThanOrEqual(blows);
      expect(s.minutes).toBeLessThan(minutes);
      readsTrue(s);
    });

  it.each(['Knife', 'Spatula'] as const)('the %s goes on to the line that says it is done', (guide) => {
    const s = followAdvice(guide, { maxMinutes: 15, aimErrorM: 0.006, seed: 7 });
    expect(s.lines.at(-1)).toContain(AS_NEAR_AS_IT_GETS);
    expect(s.fit).toBeGreaterThanOrEqual(0.8);
    expect(s.minutes).toBeLessThan(10);
    readsTrue(s);
  });
});

// A blow leaves the side on the anvil where it is. Struck on one edge only, a narrow tip walked off to that side: 22 mm over
// its last 25 on this very Knife, and up to 30 on the blade that ends a Journey.
describe('the bar is straight when the line has been followed', () => {
  it.each([['Knife', true, 1], ['Knife', false, 42], ['Pick', true, 1], ['Pick', true, 7]] as const)('%s (in a Journey: %s, seed %i)', (guide, journey, seed) => {
    const { shape: { ds, offset } } = followAdvice(guide, { journey, seed, maxMinutes: 12, aimErrorM: 0.006 }).store.piece();
    const slopes = Array.from({ length: ds.length - 1 }, (_, i) =>
      Math.hypot(offset[2 * i + 2]! - offset[2 * i]!, offset[2 * i + 3]! - offset[2 * i + 1]!) / ((ds[i]! + ds[i + 1]!) / 2));
    expect(Math.max(...slopes)).toBeLessThan(0.6);
  }, 60_000);
});

describe('in a Journey, where a bar past the edge bends, the same player still gets there', () => {
  it('Knife', () => {
    const s = followAdvice('Knife', { journey: true, untilFit: 0.8, maxMinutes: 10 });
    expect(s.fit, s.lines.slice(-8).join('\n')).toBeGreaterThanOrEqual(0.8);
    expect(s.blows).toBeLessThanOrEqual(100);
  });

  // A tool is not done with its outline: the line goes on to the punch, the hardy or the water, and that is where it is followed to.
  it.each([
    ['Wedge', 'Now part it'], ['Pick', 'Now its eye'], ['Drill', 'This iron will not harden'], ['Pry bar', 'Now bend the foot'], ['Strap', 'Now drill its holes'],
  ] as const)('%s, as far as the line "%s"', (pattern, next) => {
    for (const seed of [1, 7]) {
      const s = followAdvice(pattern, { journey: true, maxMinutes: 15, aimErrorM: 0.006, seed });
      expect(s.lines.at(-1), s.lines.slice(-8).join('\n')).toContain(next);
      expect(s.fit).toBeGreaterThanOrEqual(0.78);
      expect(s.blows).toBeLessThanOrEqual(130);
    }
  });
});
