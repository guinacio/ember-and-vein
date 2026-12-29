/** Guides for the Journey's tools and parts (docs/05 §6): advice only, reachable, and with the steps after the hammer. */
import { expect, it } from 'vitest';
import { FORGE_PATTERNS, TOOL_PATTERNS } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { compareStation, fit, HANDLE_TO, journeyPatterns, patterns, profile } from '../src/forge/patterns';
import { nextStep } from '../src/game/anvilTools';
import { lastGuide, nextGuide } from '../src/game/guidance';

const stock = () => forge.createStock(STOCK);

it('Free forge keeps its four guides, and a Journey adds sixteen', () => {
  expect(patterns).toEqual(FORGE_PATTERNS);
  expect(new Set(journeyPatterns)).toEqual(new Set([...TOOL_PATTERNS, ...FORGE_PATTERNS]));
});

it.each(TOOL_PATTERNS)('%s has an outline of its own that a hammer can reach, and starts below done', (pattern) => {
  const tip = profile(pattern, BILLET.stations - 1), root = profile(pattern, HANDLE_TO + 1);
  for (const { width, height } of [tip, root]) {
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(0.003);
    expect(Math.max(width, height)).toBeLessThan(0.04);
  }
  const start = fit(stock(), pattern);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(start).toBeLessThan(0.6);
  // A bar with that section all along it fits.
  const made = stock();
  for (let i = HANDLE_TO; i < BILLET.stations; i++) {
    const { width, height } = profile(pattern, i);
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (i * BILLET.radial + j) * 2;
      made.section[k] = made.section[k]! * (width / STOCK.widthM);
      made.section[k + 1] = made.section[k + 1]! * (height / STOCK.thicknessM);
    }
  }
  expect(fit(made, pattern)).toBeGreaterThan(0.97);
  expect(compareStation(made, pattern, 40)!.thicknessErrM).toBeCloseTo(0, 3);
  expect(nextStep(pattern, { eye: false, turnedRad: 0 })).toBeTruthy();
});

it('after the hammering, a pick wants its eye, then its curve, then hard points; a blade of Free forge nothing', () => {
  expect(nextStep('Pick', { eye: false, turnedRad: 0 })).toMatch(/eye/);
  expect(nextStep('Pick', { eye: true, turnedRad: 0 })).toMatch(/horn/);
  expect(nextStep('Pick', { eye: true, turnedRad: 0.2 })).toMatch(/harden/);
  expect(nextStep('Bracket', { eye: false, turnedRad: 0 })).toMatch(/square/);
  expect(nextStep('Knife', { eye: false, turnedRad: 0 })).toBeNull();
});

it('P goes on and Shift + P goes back, both through no guide at all', () => {
  const list = ['a', 'b'] as const;
  expect(nextGuide(list, 'a')).toBe('b');
  expect(lastGuide(list, 'b')).toBe('a');
  expect(lastGuide(list, 'a')).toBeNull();
  expect(lastGuide(list, null)).toBe('b');
});
