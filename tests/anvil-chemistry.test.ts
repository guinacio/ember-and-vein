/** Claims 7 and 8 of docs/04 §9, and what §7 says of each element, struck through the real forge. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, PartCause } from '../src/contracts/billet';
import { BILLET } from '../src/contracts/constants';
import type { Composition } from '../src/contracts/item';
import { forge } from '../src/forge';
import { breakLook, CRACK_SEEN } from '../src/game/breaking';

const N = BILLET.stations;
const CLEAN: Composition = { c: 0.08, s: 0.005, p: 0.02, slag: 0.5 };

/** Blows along a bar flat on the anvil, as a smith spreads it, until it parts or `most` have landed. */
function work(iron: Composition | undefined, tempK: number, { energyJ = 90, most = 30, peen = true } = {}) {
  const shape = forge.createStock({ lengthM: 0.3, widthM: 0.024, thicknessM: 0.024 });
  const crack = new Float32Array(N);
  const state: BilletMaterialState = {
    surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N), crack,
    ...(iron ? { composition: iron } : {}),
  };
  let cause: PartCause | undefined;
  let blows = 0;
  while (blows < most && cause === undefined) {
    const out = forge.applyStrike(shape, state, { atM: 0.2 + 0.012 * (blows % 4), rollRad: 0, energyJ, hammer: peen ? 'peen' : 'face', die: { yawRad: Math.PI / 2 } }, iron?.c ?? 0.2);
    for (let i = 0; i < N; i++) crack[i] = Math.min(1, crack[i]! + out.damage![i]!);
    cause = out.partCause;
    blows++;
  }
  return { blows, cause, crack: Math.max(...crack), shape };
}

describe('claim 8 of docs/04 §9', () => {
  const SULPHUR = { ...CLEAN, s: 0.1 }, PHOSPHORUS = { ...CLEAN, p: 0.3 };
  it('a bar with 0.10 % sulphur tears at 1250 K and not at 1420 K', () => {
    const red = work(SULPHUR, 1250), yellow = work(SULPHUR, 1420);
    expect(red.cause).toBe('hotShort');
    expect(yellow.cause).not.toBe('hotShort');
    expect(yellow.crack).toBeLessThan(CRACK_SEEN);
  });
  it('nor at a dull red, below the band', () => {
    expect(work(SULPHUR, 1080, { most: 8 }).crack).toBeLessThan(CRACK_SEEN);
  });
  it('one with 0.30 % phosphorus breaks cold and forges well hot', () => {
    expect(work(PHOSPHORUS, 293, { peen: false }).cause).toBe('coldShort');
    expect(work(PHOSPHORUS, 293, { peen: false }).blows).toBeLessThan(3);
    const hot = work(PHOSPHORUS, 1250), clean = work(CLEAN, 1250);
    expect(hot.cause).toBe(clean.cause);
    expect(hot.crack).toBeCloseTo(clean.crack, 6);
  });
});

it('bog iron stays usable: at 0.15 to 0.25 % phosphorus it takes light and medium blows cold, and breaks under full ones', () => {
  for (const p of [0.15, 0.25]) {
    const iron = { ...CLEAN, p };
    for (const energyJ of [30, 60]) expect(work(iron, 290, { energyJ, most: 20, peen: false }).cause, `${p} at ${energyJ} J`).toBeUndefined();
    expect(work(iron, 290, { peen: false }).cause).toBe('coldShort');
  }
});

it('each fault has a look of its own, and a cut or sound iron worked too far has none', () => {
  const looks = (['hotShort', 'coldShort', 'slag'] as const).map((cause) => breakLook(cause));
  expect(looks).toEqual(['raggedHot', 'flatCold', 'alongTheBar']);
  expect(breakLook('fracture', true)).toBe('burnt');
  expect(breakLook('fracture')).toBeNull();
  expect(breakLook('through')).toBeNull();
});

it('claim 7: clean iron is struck exactly as iron nobody has analysed', () => {
  const known = work({ c: 0.2, s: 0.03, p: 0.08, slag: 2 }, 1250), unknown = work(undefined, 1250);
  expect(known.shape.section).toEqual(unknown.shape.section);
  expect(known.shape.ds).toEqual(unknown.shape.ds);
  expect(known.crack).toBe(unknown.crack);
});
