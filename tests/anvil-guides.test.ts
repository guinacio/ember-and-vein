/** Guides for the Journey's tools and parts (docs/05 §6): advice only, reachable, and with the steps after the hammer. */
import { describe, expect, it } from 'vitest';
import { FORGE_PATTERNS, TOOL_PATTERNS, type ToolPattern } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { compareStation, fit, HANDLE_TO, journeyPatterns, patterns, profile } from '../src/forge/patterns';
import { nextStep, temperFor } from '../src/game/anvilTools';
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
  expect(nextStep(pattern, { eye: false, turnedRad: 0, carbonPct: 0.05 })).toBeTruthy();
});

it('after the hammering, a pick wants its eye, then hard points, a hook its curve first, and a bent one its hump struck down', () => {
  const carbonPct = 0.6;
  expect(nextStep('Pick', { eye: false, turnedRad: 0, carbonPct })).toMatch(/eye/);
  expect(nextStep('Pick', { eye: true, turnedRad: 0, carbonPct })).toMatch(/harden/);
  expect(nextStep('Pruning hook', { eye: true, turnedRad: 0, carbonPct })).toMatch(/horn/);
  expect(nextStep('Pruning hook', { eye: true, turnedRad: 1, carbonPct })).toMatch(/harden/);
  expect(nextStep('Bracket', { eye: false, turnedRad: 0, carbonPct })).toMatch(/square/);
  expect(nextStep('Knife', { eye: false, turnedRad: 0, carbonPct })).toMatch(/harden it all.*bronze.*edge/);
  expect(nextStep('Knife', { eye: false, turnedRad: 0, carbonPct: 0.1 })).toMatch(/Steel it first/);
  expect(nextStep('Knife', { eye: false, turnedRad: 0.3, carbonPct })).toMatch(/It is bent/);
  expect(nextStep('Spatula', { eye: false, turnedRad: 0.3, carbonPct })).toBeNull();
});

describe('hardening', () => {
  const BENT: readonly ToolPattern[] = ['Bracket', 'Strap hinge', 'Pry bar', 'Crank', 'Pruning hook'];
  const line = (pattern: ToolPattern, carbonPct: number) => nextStep(pattern, { eye: true, turnedRad: BENT.includes(pattern) ? 3 : 0, carbonPct })!;

  it('is asked only of iron that has the carbon for it: the rest wants steeling first', () => {
    const hardened = TOOL_PATTERNS.filter((pattern) => /magnet/.test(line(pattern, 0.6)));
    expect(hardened).toEqual(expect.arrayContaining(['Drill', 'Gad', 'Chisel', 'Pick', 'Pry bar', 'Pruning hook', 'Flat spring', 'Touchmark']));
    expect(hardened).toHaveLength(8);
    for (const pattern of hardened) {
      expect(line(pattern, 0.05), pattern).toMatch(/will not harden.*Steel it first/);
      expect(line(pattern, 0.29), pattern).toMatch(/Steel it first/);
      // At the end alone it is tempered by the heat left behind it, and all through on the plate. Either way to its own colour.
      expect(line(pattern, 0.3), pattern).toMatch(new RegExp(`(back in when it shows|temper it to) ${temperFor(pattern)}`));
      // Cherry is enough and orange makes the grain coarse: the magnet says when.
      expect(line(pattern, 0.6), pattern).toMatch(/cherry, until the magnet lets go/);
      expect(line(pattern, 0.6), pattern).not.toMatch(/orange/);
    }
    for (const pattern of TOOL_PATTERNS.filter((one) => !hardened.includes(one))) expect(line(pattern, 0.05), pattern).toBe(line(pattern, 0.6));
  });

  it('comes after the mark is cut: files skate on a hard touchmark', () => {
    const words = line('Touchmark', 0.6);
    expect(words.indexOf('cut the mark')).toBeGreaterThan(-1);
    expect(words.indexOf('harden')).toBeGreaterThan(words.indexOf('cut the mark'));
  });
});

it('P goes on and Shift + P goes back, both through no guide at all', () => {
  const list = ['a', 'b'] as const;
  expect(nextGuide(list, 'a')).toBe('b');
  expect(lastGuide(list, 'b')).toBe('a');
  expect(lastGuide(list, 'a')).toBeNull();
  expect(lastGuide(list, null)).toBe('b');
});
