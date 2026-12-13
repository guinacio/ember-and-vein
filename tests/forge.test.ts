import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, HammerKind } from '../src/contracts/billet';
import { BILLET, STOCK, TEMP_K } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { surfaceAtM } from '../src/forge/strike';

const N = BILLET.stations;
const R = BILLET.radial;

function uniformState(tempK: number, workHardening = 0): BilletMaterialState {
  return {
    surfaceK: new Float32Array(N).fill(tempK),
    coreK: new Float32Array(N).fill(tempK),
    workHardening: new Float32Array(N).fill(workHardening),
  };
}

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

function point(shape: BilletShape, i: number, j: number): [number, number] {
  const o = (i * R + (j % R)) * 2;
  return [shape.section[o]!, shape.section[o + 1]!];
}

function area(shape: BilletShape, i: number): number {
  return forge.summarize(shape).area[i]!;
}

/** Extents of a station along u and along v. */
function extents(shape: BilletShape, i: number): { u: number; v: number } {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let j = 0; j < R; j++) {
    const [u, v] = point(shape, i, j);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  return { u: maxU - minU, v: maxV - minV };
}

/** Minimum width over all directions (sampled finely). */
function minWidthSampled(shape: BilletShape, i: number): number {
  let best = Infinity;
  for (let k = 0; k < 360; k++) {
    const a = (k * Math.PI) / 360;
    const du = Math.cos(a), dv = Math.sin(a);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < R; j++) {
      const [u, v] = point(shape, i, j);
      const p = u * du + v * dv;
      lo = Math.min(lo, p); hi = Math.max(hi, p);
    }
    best = Math.min(best, hi - lo);
  }
  return best;
}

function expectHealthy(shape: BilletShape): void {
  for (let i = 0; i < N; i++) {
    expect(Number.isFinite(shape.ds[i]!)).toBe(true);
    expect(shape.ds[i]!).toBeGreaterThan(0);
    expect(area(shape, i)).toBeGreaterThan(0);
    let cu = 0, cv = 0;
    for (let j = 0; j < R; j++) {
      const [au, av] = point(shape, i, j);
      const [bu, bv] = point(shape, i, j + 1);
      const [cu2, cv2] = point(shape, i, j + 2);
      expect(Number.isFinite(au) && Number.isFinite(av)).toBe(true);
      const e1u = bu - au, e1v = bv - av, e2u = cu2 - bu, e2v = cv2 - bv;
      const cross = e1u * e2v - e1v * e2u;
      const scale = Math.hypot(e1u, e1v) * Math.hypot(e2u, e2v);
      // Convex, CCW: every turn is left or straight.
      expect(cross).toBeGreaterThanOrEqual(-1e-4 * scale);
      cu += au; cv += av;
    }
    // Centred on the spine.
    expect(Math.abs(cu / R)).toBeLessThan(1e-4);
    expect(Math.abs(cv / R)).toBeLessThan(1e-4);
  }
}

describe('forge stock', () => {
  it('is an exact rectangle of the stock dimensions', () => {
    const shape = forge.createStock(STOCK);
    expect(forge.lengthM(shape)).toBeCloseTo(STOCK.lengthM, 6);
    expect(forge.volumeM3(shape)).toBeCloseTo(STOCK.lengthM * STOCK.widthM * STOCK.thicknessM, 10);
    const s = forge.summarize(shape);
    expect(s.area[0]!).toBeCloseTo(STOCK.widthM * STOCK.thicknessM, 10);
    expect(s.perimeter[0]!).toBeCloseTo(2 * (STOCK.widthM + STOCK.thicknessM), 8);
    expect(extents(shape, 10)).toEqual({ u: expect.closeTo(STOCK.widthM, 8), v: expect.closeTo(STOCK.thicknessM, 8) });
    expectHealthy(shape);
  });
});

describe('forge strike', () => {
  it('conserves volume over 1000 seeded random strikes and keeps sections convex', () => {
    const shape = forge.createStock(STOCK);
    const v0 = forge.volumeM3(shape);
    const rand = rng(1234);
    const state = uniformState(1200);
    for (let k = 0; k < 1000; k++) {
      const len = forge.lengthM(shape);
      for (let i = 0; i < N; i++) {
        state.surfaceK[i] = 700 + rand() * 700;
        state.coreK[i] = state.surfaceK[i]! - rand() * 100;
        state.workHardening[i] = rand() * 0.5;
      }
      const res = forge.applyStrike(
        shape,
        state,
        {
          atM: -0.02 + rand() * (len + 0.04),
          rollRad: rand() * Math.PI * 2,
          energyJ: 15 + rand() * 75,
          hammer: rand() < 0.5 ? 'face' : 'peen',
        },
        STOCK.carbonPct,
      );
      expect(Number.isFinite(res.peakStrain)).toBe(true);
    }
    const v1 = forge.volumeM3(shape);
    console.info(`1000 strikes: volume drift ${(((v1 - v0) / v0) * 100).toFixed(5)}%, length ${forge.lengthM(shape).toFixed(4)} m`);
    expect(Math.abs(v1 - v0) / v0).toBeLessThan(0.005);
    expectHealthy(shape);
  });

  it('strains hot steel at least 8x more than cold, and flags cold blows', () => {
    const blow = { atM: 0.15, rollRad: 0, energyJ: 60, hammer: 'face' as const };
    const hot = forge.applyStrike(forge.createStock(STOCK), uniformState(1273), blow, STOCK.carbonPct);
    const cold = forge.applyStrike(forge.createStock(STOCK), uniformState(300), blow, STOCK.carbonPct);
    console.info(`peak strain 1273 K ${hot.peakStrain.toFixed(4)}, 300 K ${cold.peakStrain.toFixed(5)}, ratio ${(hot.peakStrain / cold.peakStrain).toFixed(1)}`);
    expect(hot.peakStrain).toBeGreaterThanOrEqual(8 * cold.peakStrain);
    expect(cold.peakStrain).toBeGreaterThan(0);
    expect(hot.cold).toBe(false);
    expect(cold.cold).toBe(true);
    expect(cold.tempAtHitK).toBeCloseTo(300, 3);
    const edge = forge.applyStrike(forge.createStock(STOCK), uniformState(TEMP_K.plasticFloor - 1), blow, STOCK.carbonPct);
    expect(edge.cold).toBe(true);
  });

  it('a mid-range face blow at 1273 K gives a moderate strain', () => {
    const res = forge.applyStrike(
      forge.createStock(STOCK),
      uniformState(1273),
      { atM: 0.15, rollRad: 0, energyJ: 60, hammer: 'face' },
      STOCK.carbonPct,
    );
    expect(res.peakStrain).toBeGreaterThanOrEqual(0.06);
    expect(res.peakStrain).toBeLessThanOrEqual(0.16);
    // Footprint: several stations strained, symmetric falloff, none applied far away.
    expect(res.strain.filter((e) => e > 0).length).toBeGreaterThan(3);
    expect(res.strain[0]).toBe(0);
    expect(res.strain[N - 1]).toBe(0);
  });

  it('hotter surface, hotter core, less work hardening and thinner sections all move more', () => {
    const blow = { atM: 0.15, rollRad: 0, energyJ: 40, hammer: 'face' as const };
    const base = forge.applyStrike(forge.createStock(STOCK), uniformState(1150), blow, STOCK.carbonPct).peakStrain;
    const coldCore = uniformState(1150);
    coldCore.coreK.fill(950);
    expect(forge.applyStrike(forge.createStock(STOCK), coldCore, blow, STOCK.carbonPct).peakStrain).toBeLessThan(base);
    expect(forge.applyStrike(forge.createStock(STOCK), uniformState(1150, 0.8), blow, STOCK.carbonPct).peakStrain).toBeLessThan(base);
    const thin = forge.applyStrike(
      forge.createStock({ lengthM: STOCK.lengthM, widthM: 0.016, thicknessM: 0.016 }),
      uniformState(1150),
      blow,
      STOCK.carbonPct,
    ).peakStrain;
    expect(thin).toBeGreaterThan(base);
  });

  it('conserves each station volume and compresses along the blow axis', () => {
    const shape = forge.createStock(STOCK);
    const before = forge.summarize(shape);
    const res = forge.applyStrike(shape, uniformState(1273), { atM: 0.15, rollRad: 0, energyJ: 60, hammer: 'face' }, STOCK.carbonPct);
    const after = forge.summarize(shape);
    for (let i = 0; i < N; i++) {
      expect(after.area[i]! * after.ds[i]!).toBeCloseTo(before.area[i]! * before.ds[i]!, 12);
    }
    const hit = res.strain.indexOf(res.peakStrain);
    const ext = extents(shape, hit);
    // roll 0 blows along v: thinner in v, wider in u.
    expect(ext.v).toBeCloseTo(STOCK.thicknessM * Math.exp(-res.peakStrain), 6);
    expect(ext.u).toBeCloseTo(STOCK.widthM * Math.exp(0.5 * res.peakStrain), 6);
    // roll PI/2 blows along u.
    const s2 = forge.createStock(STOCK);
    const r2 = forge.applyStrike(s2, uniformState(1273), { atM: 0.15, rollRad: Math.PI / 2, energyJ: 60, hammer: 'face' }, STOCK.carbonPct);
    expect(extents(s2, hit).u).toBeCloseTo(STOCK.widthM * Math.exp(-r2.peakStrain), 6);
  });

  it('peen elongates more than face for equal energy', () => {
    const grow = (hammer: HammerKind): number => {
      const shape = forge.createStock(STOCK);
      forge.applyStrike(shape, uniformState(1273), { atM: 0.15, rollRad: 0, energyJ: 60, hammer }, STOCK.carbonPct);
      return forge.lengthM(shape) - STOCK.lengthM;
    };
    const face = grow('face');
    const peen = grow('peen');
    console.info(`elongation face ${(face * 1000).toFixed(3)} mm, peen ${(peen * 1000).toFixed(3)} mm`);
    expect(face).toBeGreaterThan(0);
    expect(peen).toBeGreaterThan(face);
  });

  it('a blow that misses the bar does nothing', () => {
    for (const atM of [-0.01, STOCK.lengthM + 0.01, Number.NaN]) {
      const shape = forge.createStock(STOCK);
      const section = new Float32Array(shape.section);
      const ds = new Float32Array(shape.ds);
      const res = forge.applyStrike(shape, uniformState(1273), { atM, rollRad: 0, energyJ: 90, hammer: 'face' }, STOCK.carbonPct);
      expect(res.peakStrain).toBe(0);
      expect(res.strain.every((e) => e === 0)).toBe(true);
      expect(res.cold).toBe(false);
      expect(shape.section).toEqual(section);
      expect(shape.ds).toEqual(ds);
    }
  });

  it('is deterministic', () => {
    const run = (): BilletShape => {
      const shape = forge.createStock(STOCK);
      const rand = rng(7);
      for (let k = 0; k < 50; k++) {
        forge.applyStrike(shape, uniformState(1250), { atM: rand() * 0.3, rollRad: rand() * 6, energyJ: 60, hammer: 'face' }, 0.2);
      }
      return shape;
    };
    const a = run();
    const b = run();
    expect(a.section).toEqual(b.section);
    expect(a.ds).toEqual(b.ds);
  });

  it('90-degree discipline: alternating blows draw a square taper; tang untouched', () => {
    const shape = forge.createStock(STOCK);
    const tang = { ds: shape.ds[0], section: shape.section.slice(0, R * 2) };
    const state = uniformState(1273);
    // Work from the shoulder to the tip: each spot gets a blow, a quarter turn, and a blow.
    for (let k = 0; k < 30; k++) {
      const len = forge.lengthM(shape);
      const at = len * (2 / 3 + (1 / 3) * (Math.floor(k / 2) / 14));
      forge.applyStrike(shape, state, { atM: at, rollRad: k % 2 === 0 ? 0 : Math.PI / 2, energyJ: 60, hammer: 'face' }, STOCK.carbonPct);
    }
    const s = forge.summarize(shape);
    const tip = extents(shape, N - 1);
    const aspect = Math.max(tip.u, tip.v) / Math.min(tip.u, tip.v);
    console.info(
      `taper: tip area ${(s.area[N - 1]! * 1e6).toFixed(1)} mm2 vs tang ${(s.area[0]! * 1e6).toFixed(1)} mm2, ` +
        `length ${(forge.lengthM(shape) * 1000).toFixed(1)} mm, tip aspect ${aspect.toFixed(3)}`,
    );
    expect(s.area[N - 1]!).toBeLessThan(0.75 * s.area[0]!);
    expect(forge.lengthM(shape)).toBeGreaterThan(STOCK.lengthM * 1.05);
    expect(aspect).toBeLessThan(1.6);
    expect(shape.ds[0]).toBe(tang.ds);
    expect(shape.section.slice(0, R * 2)).toEqual(tang.section);
    expectHealthy(shape);
  });

  it('striking only one face flattens the bar wide', () => {
    const shape = forge.createStock(STOCK);
    for (let k = 0; k < 30; k++) {
      const len = forge.lengthM(shape);
      const at = len * (2 / 3 + (1 / 3) * (Math.floor(k / 2) / 14));
      forge.applyStrike(shape, uniformState(1273), { atM: at, rollRad: 0, energyJ: 60, hammer: 'face' }, STOCK.carbonPct);
    }
    const tip = extents(shape, N - 3);
    expect(tip.u / tip.v).toBeGreaterThan(2);
  });

  it('many blows in one spot and odd roll angles stay healthy and >= ~3 mm thick', () => {
    const shape = forge.createStock(STOCK);
    const state = uniformState(1450);
    for (let k = 0; k < 300; k++) {
      forge.applyStrike(shape, state, { atM: 0.2, rollRad: 0.37, energyJ: 90, hammer: k % 3 === 0 ? 'peen' : 'face' }, STOCK.carbonPct);
    }
    for (let k = 0; k < 300; k++) {
      forge.applyStrike(shape, state, { atM: 0.1, rollRad: k * 1.1, energyJ: 90, hammer: 'face' }, STOCK.carbonPct);
    }
    expectHealthy(shape);
    let thinnest = Infinity;
    for (let i = 0; i < N; i++) thinnest = Math.min(thinnest, minWidthSampled(shape, i));
    expect(thinnest).toBeGreaterThan(0.0029);
    expect(thinnest).toBeLessThan(0.0035); // the floor was actually reached
  });
});

describe('a heavily drawn bar', () => {
  // Regression: one station could stretch to 40 cm, and blows between station centres did nothing.
  it('can still be struck anywhere along it, by either face', () => {
    const shape = forge.createStock(STOCK);
    const hot = uniformState(1400);
    for (let blow = 0; blow < 200; blow++) {
      const hammer: HammerKind = blow % 3 === 2 ? 'peen' : 'face';
      forge.applyStrike(shape, hot, { atM: 0.255, rollRad: (Math.floor(blow / 4) % 2) * (Math.PI / 2), energyJ: 90, hammer }, STOCK.carbonPct);
    }
    const length = forge.lengthM(shape);
    for (let step = 0; step <= 200; step++) {
      for (const hammer of ['face', 'peen'] as const) {
        const moved = [0, Math.PI / 2].some((rollRad) => {
          const copy = { ds: shape.ds.slice(), offset: shape.offset.slice(), section: shape.section.slice() };
          const atM = (length * step) / 200;
          return forge.applyStrike(copy, hot, { atM, rollRad, energyJ: 90, hammer }, STOCK.carbonPct).peakStrain > 0;
        });
        expect(moved, `${hammer} at ${((length * step) / 200).toFixed(3)} m of ${length.toFixed(3)} m`).toBe(true);
      }
    }
    expectHealthy(shape);
  });
});

describe('surfaceAtM', () => {
  const fresh = () => forge.createStock(STOCK);
  const shape = fresh();
  const ramp = new Float32Array(N).map((_, i) => 800 + 10 * i);
  const centre = (i: number) => shape.ds.reduce((x, d, k) => (k < i ? x + d : k === i ? x + d / 2 : x), 0);

  it('equals surfaceK at a station centre and the mean midway between two', () => {
    expect(surfaceAtM(shape, ramp, centre(7))).toBeCloseTo(ramp[7]!, 3);
    expect(surfaceAtM(shape, ramp, (centre(7) + centre(8)) / 2)).toBeCloseTo((ramp[7]! + ramp[8]!) / 2, 3);
    expect(surfaceAtM(shape, ramp, -1)).toBe(ramp[0]);
    expect(surfaceAtM(shape, ramp, 99)).toBe(ramp[N - 1]);
  });

  it('is the temperature applyStrike judges cold by', () => {
    for (const atM of [0.01, centre(3), 0.1234, 0.2]) {
      const shape = fresh();
      const state = { surfaceK: ramp.slice(), coreK: ramp.slice(), workHardening: new Float32Array(N) };
      const blow = { atM, rollRad: 0, energyJ: 40, hammer: 'face' as const };
      const expected = surfaceAtM(shape, ramp, atM); // a strike reshapes the bar, so read it first
      const hit = forge.applyStrike(shape, state, blow, STOCK.carbonPct);
      expect(hit.tempAtHitK, `at ${atM}`).toBeCloseTo(expected, 3);
      expect(hit.cold).toBe(hit.tempAtHitK < TEMP_K.plasticFloor);
    }
  });
});
