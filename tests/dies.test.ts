/** Strike v2 phase B (docs/17 §5, §10 B): the dies and the spread rule. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, HammerKind, StrikeDie, StrikeInput } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { SUPPORT_KINDS } from '../src/contracts/handling';
import { forge } from '../src/forge';
import { dieOf, dieSpread, spreadShare } from '../src/forge/dies';
import { dimensions, fit } from '../src/forge/patterns';
import { DIES, SPREAD } from '../src/forge/tuning';
import { solveContact, strikeRest } from '../src/game/contact';
import { TANG_GRIP } from '../src/game/grip';
import { ANVIL_HOME } from '../src/game/pose';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { cloneShape } from './helpers/smith';

const N = BILLET.stations;
const ALONG = Math.PI / 2;
type Die = 'face' | 'across' | 'along';
const HAMMER: Record<Die, HammerKind> = { face: 'face', across: 'peen', along: 'peen' };
const YAW: Record<Die, number> = { face: 0, across: 0, along: ALONG };

const uniform = (tempK: number): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N),
});
const centre = (shape: BilletShape, i: number) => shape.ds.reduce((x, d, k) => (k < i ? x + d : k === i ? x + d / 2 : x), 0);
const blowOf = (die: Die, atM: number, energyJ = 90, rollRad = 0): StrikeInput =>
  ({ atM, rollRad, energyJ, hammer: HAMMER[die], die: { yawRad: YAW[die] } });

/** mulberry32 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the spread rule', () => {
  it('gives docs/17 §5.1’s shares per die on 12, 24 and 48 mm bars', () => {
    const table: [Die, number, number, number][] = [
      ['face', 0.70, 0.51, 0.39],
      ['across', 0.40, 0.28, 0.25],
      ['along', 0.74, 0.74, 0.74],
    ];
    for (const [die, w12, w24, w48] of table) {
      const d = dieOf(HAMMER[die], YAW[die]);
      expect(dieSpread(d, 0.012), die).toBeCloseTo(w12, 2);
      expect(dieSpread(d, 0.024), die).toBeCloseTo(w24, 2);
      expect(dieSpread(d, 0.048), die).toBeCloseTo(w48, 2);
    }
    expect(spreadShare(1, 0)).toBe(spreadShare(SPREAD.maxRatio, 1));
    expect(spreadShare(Number.NaN, 1)).toBe(spreadShare(SPREAD.maxRatio, 1));
    expect(spreadShare(0, 1)).toBe(SPREAD.c0);
  });

  it('is continuous in the bar’s width: no step as the bar passes the die’s width, on the face or the horn', () => {
    for (const die of ['face', 'across', 'along'] as const) {
      for (const onHorn of [false, true]) {
        const d = dieOf(HAMMER[die], YAW[die]);
        let last = dieSpread(d, 0.002, onHorn);
        for (let w = 0.00201; w <= 0.08; w += 0.00001) {
          const s = dieSpread(d, w, onHorn);
          expect(Math.abs(s - last), `${die} ${onHorn ? 'horn' : 'face'} at ${(w * 1000).toFixed(2)} mm`).toBeLessThan(2e-3);
          last = s;
        }
      }
    }
  });

  it('turns the peen continuously from across to along, and the face ignores the yaw', () => {
    expect(dieOf('peen', 0)).toBe(DIES.peenAcross);
    expect(dieOf('peen', ALONG)).toBe(DIES.peenAlong);
    expect(dieOf('peen', -ALONG)).toBe(DIES.peenAlong);
    expect(dieOf('peen', Math.PI)).toBe(DIES.peenAcross);
    expect(dieOf('face', ALONG)).toBe(DIES.face);
    let last = dieSpread(dieOf('peen', 0), 0.024);
    for (let k = 1; k <= 90; k++) {
      const s = dieSpread(dieOf('peen', (k / 90) * ALONG), 0.024);
      expect(s).toBeGreaterThanOrEqual(last - 1e-12);
      expect(s - last).toBeLessThan(0.03);
      last = s;
    }
  });
});

describe('the strike with a die', () => {
  /** Width and length strain of one heavy blow at the aim station of fresh 24 mm stock. */
  const strains = (die: Die) => {
    const shape = forge.createStock(STOCK);
    const i = 24;
    const before = { w: dimensions(shape, i).width, ds: shape.ds[i]! };
    forge.applyStrike(shape, uniform(1250), blowOf(die, centre(shape, i)), STOCK.carbonPct);
    return { width: Math.log(dimensions(shape, i).width / before.w), length: Math.log(shape.ds[i]! / before.ds) };
  };

  it('the peen along the bar widens: width strain over length strain above 2 on 24 mm stock; across, under 0.5', () => {
    const along = strains('along'), across = strains('across'), face = strains('face');
    expect(along.width / along.length).toBeGreaterThan(2);
    expect(across.width / across.length).toBeLessThan(0.5);
    // The face on stock splits about evenly, as before the dies.
    expect(face.width / face.length).toBeGreaterThan(0.9);
    expect(face.width / face.length).toBeLessThan(1.15);
  });

  it('docs/17 §2.4 as a regression: the peen along the bar spreads a Spatula blank to 60 mm at 6.5 mm within 40 blows', () => {
    // At 1300 K, 90 J, bar flat: strike the thickest of stations 30 to 47 until their mean is 6.5 mm.
    const work = (die: Die) => {
      const shape = forge.createStock(STOCK);
      const mean = (f: (i: number) => number) => {
        let sum = 0;
        for (let i = 30; i < N; i++) sum += f(i);
        return sum / (N - 30);
      };
      let blows = 0;
      while (blows < 120 && mean((i) => dimensions(shape, i).height) > 0.0065) {
        let pick = 30;
        for (let i = 31; i < N; i++) if (dimensions(shape, i).height > dimensions(shape, pick).height) pick = i;
        forge.applyStrike(shape, uniform(1300), blowOf(die, centre(shape, pick)), STOCK.carbonPct);
        blows++;
      }
      return { blows, width: mean((i) => dimensions(shape, i).width), fit: fit(shape, 'Spatula') };
    };
    // Measured: peen along 33 blows, 64.5 mm, fit 54.3 %; face 42 blows, 42.6 mm, 39.6 %.
    const along = work('along'), face = work('face');
    expect(along.blows).toBeLessThanOrEqual(40);
    expect(along.width).toBeGreaterThanOrEqual(0.06);
    expect(face.width).toBeLessThan(0.05);
    expect(along.fit).toBeGreaterThan(face.fit + 0.1);
  });

  it('with no die, or a die with no yaw, a blow keeps the fixed shares bit for bit', () => {
    for (const hammer of ['face', 'peen'] as const) {
      for (const die of [undefined, {}, { yawRad: Number.NaN }, { tiltRad: 0.2, acrossM: 0.003, pitchRad: 0.1 }] as (StrikeDie | undefined)[]) {
        const plain = forge.createStock(STOCK), other = forge.createStock(STOCK);
        const blow: StrikeInput = { atM: 0.2, rollRad: 0.3, energyJ: 70, hammer };
        const a = forge.applyStrike(plain, uniform(1250), blow, STOCK.carbonPct);
        const b = forge.applyStrike(other, uniform(1250), { ...blow, die }, STOCK.carbonPct);
        expect(b).toStrictEqual(a);
        expect(other.section).toEqual(plain.section);
        expect(other.ds).toEqual(plain.ds);
      }
    }
  });

  it('the horn spreads by the same rule: the horn is a lower die narrow across the bar', () => {
    const onHorn = forge.createStock(STOCK), onFace = forge.createStock(STOCK);
    const hornRest = strikeRest(solveContact(onHorn, TANG_GRIP, { ...ANVIL_HOME, x: -0.6 }, 0, ANVIL_GEOMETRY), TANG_GRIP);
    expect(SUPPORT_KINDS[hornRest.support[N - 1]!]).toBe('horn');
    const faceRest = strikeRest(solveContact(onFace, TANG_GRIP, ANVIL_HOME, 0, ANVIL_GEOMETRY), TANG_GRIP);
    const atM = centre(onHorn, N - 1);
    forge.applyStrike(onHorn, uniform(1200), { ...blowOf('face', atM), rest: hornRest }, STOCK.carbonPct);
    forge.applyStrike(onFace, uniform(1200), { ...blowOf('face', atM), rest: faceRest }, STOCK.carbonPct);
    const ratio = (shape: BilletShape) =>
      Math.log(dimensions(shape, N - 1).width / STOCK.widthM) / Math.log(shape.ds[N - 1]! / (STOCK.lengthM / N));
    // Along the horn the face's patch is 30 by 10 mm: S 0.74, against 0.51 on the face.
    expect(ratio(onHorn)).toBeGreaterThan(2);
    expect(ratio(onFace)).toBeLessThan(1.15);
    expect(forge.volumeM3(onHorn)).toBeCloseTo(STOCK.lengthM * STOCK.widthM * STOCK.thicknessM, 10);
  });

  it('volume drifts under 0.1 % over 1,000 seeded blows with mixed dies', () => {
    const shape = forge.createStock(STOCK);
    const v0 = forge.volumeM3(shape);
    const rand = rng(4321);
    const state = uniform(1200);
    const dies: Die[] = ['face', 'across', 'along'];
    for (let k = 0; k < 1000; k++) {
      for (let i = 0; i < N; i++) {
        state.surfaceK[i] = 800 + rand() * 650;
        state.coreK[i] = state.surfaceK[i]! - rand() * 80;
        state.workHardening[i] = rand() * 0.5;
      }
      const die = dies[Math.floor(rand() * 3)]!;
      const blow = blowOf(die, rand() * forge.lengthM(shape), 15 + rand() * 75, rand() * Math.PI * 2);
      // Now and then a yaw part way round.
      if (die !== 'face' && rand() < 0.2) blow.die = { yawRad: rand() * Math.PI };
      forge.applyStrike(shape, state, blow, STOCK.carbonPct);
    }
    const drift = Math.abs(forge.volumeM3(shape) - v0) / v0;
    expect(drift).toBeLessThan(0.001);
    for (let i = 0; i < N; i++) {
      expect(Number.isFinite(shape.ds[i]!)).toBe(true);
      expect(shape.ds[i]!).toBeGreaterThan(0);
    }
  });
});

describe('the cost of a blow', () => {
  it('stays well under docs/07 §3.2’s 0.4 ms with the friction hill, the rate and the spread rule', () => {
    // Measured (C:/tmp harness, 4,000 mixed blows on fresh stock): 28 µs before phase A, 36 µs after B.
    const rand = rng(99);
    const state = uniform(1250);
    const dies: Die[] = ['face', 'across', 'along'];
    const blows = Array.from({ length: 600 }, (_, k) => blowOf(dies[k % 3]!, 0.05 + rand() * 0.24, 15 + rand() * 75, rand() < 0.5 ? 0 : ALONG));
    // The fastest of several timed passes, each on fresh stock: the suite runs in parallel workers, and a pass reads
    // the other workers' load as the blow's cost. One quiet pass is enough, and a blow that is too dear has none.
    const limitMs = 0.2;
    let perBlowMs = Infinity;
    for (let pass = 0; pass < 20 && perBlowMs >= limitMs; pass++) {
      const shapes = blows.map(() => forge.createStock(STOCK));
      for (let k = 0; k < 100; k++) forge.applyStrike(shapes[k]!, state, blows[k]!, STOCK.carbonPct);
      const t0 = performance.now();
      for (let k = 100; k < blows.length; k++) forge.applyStrike(shapes[k]!, state, blows[k]!, STOCK.carbonPct);
      perBlowMs = Math.min(perBlowMs, (performance.now() - t0) / (blows.length - 100));
    }
    expect(perBlowMs).toBeLessThan(limitMs);
  });
});

describe('pace with the three dies (docs/17 §5.3)', () => {
  it('a greedy smith reaches 75 % of the Spatula at 1400 K within 15 blows and ends above 88 %', () => {
    // One-blow lookahead over every station centre, flat and on edge, the three dies, 15 to 90 J. Measured: 50 % at
    // blow 7, 75 % at 11, best 92.2 % (before phase A: 9, 21 and 77.6 %).
    const state = uniform(1400);
    let shape = forge.createStock(STOCK);
    let best = fit(shape, 'Spatula');
    let to75 = -1;
    for (let n = 1; n <= 60; n++) {
      let pick: { shape: BilletShape; score: number } | null = null;
      for (let i = 0; i < N; i++) {
        const atM = centre(shape, i);
        for (const rollRad of [0, Math.PI / 2]) for (const die of ['face', 'across', 'along'] as const) for (const e of [15, 30, 60, 90]) {
          const trial = cloneShape(shape);
          forge.applyStrike(trial, state, blowOf(die, atM, e, rollRad), STOCK.carbonPct);
          const s = fit(trial, 'Spatula');
          if (s > best + 1e-9 && (!pick || s > pick.score)) pick = { shape: trial, score: s };
        }
      }
      if (!pick) break;
      shape = pick.shape;
      best = pick.score;
      if (to75 < 0 && best >= 0.75) to75 = n;
    }
    expect(to75).toBeGreaterThan(0);
    expect(to75).toBeLessThanOrEqual(15);
    expect(best).toBeGreaterThan(0.88);
  }, 60_000);
});
