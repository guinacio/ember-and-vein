import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, HammerKind, StrikeInput } from '../src/contracts/billet';
import { BILLET, STOCK, TEMP_K } from '../src/contracts/constants';
import { SUPPORT_KINDS, type BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { reach01, surfaceAtM } from '../src/forge/strike';
import { HAMMERS, STRIKE, SUPPORT } from '../src/forge/tuning';
import { solveContact, strikeRest } from '../src/game/contact';
import { TANG_GRIP } from '../src/game/grip';
import { ANVIL_HOME } from '../src/game/pose';
import { materialRoll } from '../src/game/stations/anvil';
import { ANVIL_GEOMETRY } from '../src/world/layout';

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

  it('many blows in one spot and odd roll angles stay healthy, and the friction hill holds the last millimetres', () => {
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
    // Before strike v2 phase C the 3 mm floor stopped every blow (2.9 to 3.5 mm here). It is gone: the bar goes
    // under 3 mm, but 600 heavy blows at 1450 K leave 1.66 mm, well clear of the 0.5 mm numerical floor.
    expect(thinnest).toBeGreaterThan(0.0012);
    expect(thinnest).toBeLessThan(STRIKE.minThicknessM);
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

describe('the support bounds the blow (playtest F7, docs/15)', () => {
  const HOT = 1200;
  const TIP: Grip = { end: 'tip', fromEndM: 0 };
  const lengthOf = (shape: BilletShape) => forge.lengthM(shape);
  const copy = (s: BilletShape): BilletShape => ({ ...s, ds: s.ds.slice(), section: s.section.slice(), offset: s.offset.slice() });
  /** What the bar rests on, laid on the anvil in `pose`. */
  const restOf = (shape: BilletShape, pose: BarPose = ANVIL_HOME, grip: Grip = TANG_GRIP, handRoll = 0) =>
    strikeRest(solveContact(shape, grip, pose, handRoll, ANVIL_GEOMETRY), grip);
  const centreOf = (shape: BilletShape, i: number) => shape.ds.reduce((x, d, k) => (k < i ? x + d : k === i ? x + d / 2 : x), 0);

  it('a bar lying flat on the face, every station under the hammer touching, is struck bit-identically with and without rest', () => {
    for (const grip of [TANG_GRIP, TIP]) {
      for (const hammer of ['face', 'peen'] as HammerKind[]) {
        for (const handRoll of [0, Math.PI / 2, Math.PI, .4]) {
          const plain = forge.createStock(STOCK);
          const rested = forge.createStock(STOCK);
          // Twenty centimetres from the held end the whole footprint lies on the face.
          const atM = grip.end === 'tang' ? .2 : .1;
          for (let n = 0; n < 6; n++) {
            const blow: StrikeInput = { atM: atM + .004 * n, rollRad: materialRoll(grip, handRoll), energyJ: 30 + 12 * n, hammer };
            const rest = restOf(rested, ANVIL_HOME, grip, handRoll);
            const a = forge.applyStrike(plain, uniformState(HOT), blow, STOCK.carbonPct);
            const b = forge.applyStrike(rested, uniformState(HOT), { ...blow, rest }, STOCK.carbonPct);
            // No set-down fields either: the result is the M1 result, key for key.
            expect(b, `${grip.end} ${hammer} roll ${handRoll} blow ${n}`).toStrictEqual(a);
            expect(a.peakStrain).toBeGreaterThan(0);
            expect(rested.section).toEqual(plain.section);
            expect(rested.ds).toEqual(plain.ds);
            expect(rested.offset).toEqual(plain.offset);
          }
        }
      }
    }
  });

  it('a half-face blow over the heel end sets a shoulder: the metal past the edge takes no strain and the carried metal takes the blow', () => {
    // Slid toward the heel: the last 3 cm of the bar hang past the end of the face.
    const pose: BarPose = { ...ANVIL_HOME, x: -.05 };
    const edgeM = ANVIL_GEOMETRY.face.x1 - pose.x;
    const blow = (shape: BilletShape, rest: boolean) => forge.applyStrike(
      shape, uniformState(HOT),
      { atM: edgeM - .004, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest ? restOf(shape, pose) : undefined }, STOCK.carbonPct,
    );
    const shouldered = forge.createStock(STOCK), smeared = forge.createStock(STOCK);
    const first = blow(shouldered, true), plain = blow(smeared, false);
    // Stations 44 to 47 are over nothing: no strain at all, where the M1 blow smeared across the edge.
    for (let i = 44; i < N; i++) {
      expect(first.strain[i]).toBe(0);
      expect(extents(shouldered, i).v).toBeCloseTo(STOCK.thicknessM, 9);
    }
    expect(plain.strain[44]).toBeGreaterThan(.04);
    // The blow's energy goes into the half that is carried, so it bites deeper there.
    expect(first.strain[42]).toBeGreaterThan(plain.strain[42]! * 1.15);
    blow(shouldered, true);
    blow(shouldered, true);
    blow(smeared, false);
    blow(smeared, false);
    const step = (shape: BilletShape) => Math.max(...Array.from({ length: 8 }, (_, k) => extents(shape, 40 + k).v - extents(shape, 39 + k).v));
    // Three blows: a step of more than 4 mm from one station to the next, against a ramp of about 2 mm a station.
    expect(step(shouldered)).toBeGreaterThan(.004);
    expect(step(smeared)).toBeLessThan(.003);
    expect(forge.volumeM3(shouldered)).toBeCloseTo(STOCK.lengthM * STOCK.widthM * STOCK.thicknessM, 10);
    expectHealthy(shouldered);
  });

  it('and over the step edge: the part of the bar over the step, 35 mm below the face, is left alone', () => {
    const shape = forge.createStock(STOCK);
    const rest = restOf(shape);
    // At home the first eight stations are over the step, and the ninth crosses the edge of the face.
    expect(rest.clearanceM[7]).toBeCloseTo(.035, 4);
    expect(rest.clearanceM[8]).toBe(0);
    const result = forge.applyStrike(shape, uniformState(HOT), { atM: .059, rollRad: 0, energyJ: 90, hammer: 'face', rest }, STOCK.carbonPct);
    for (let i = 0; i < 8; i++) expect(result.strain[i]).toBe(0);
    expect(result.strain[8]).toBeGreaterThan(.1);
    expect(extents(shape, 7).v - extents(shape, 8).v).toBeGreaterThan(.002);
  });

  it('the reach is soft: a neighbour hovering a millimetre or two is forged with the rest (no ridge), and the share falls to nothing at a centimetre without a cliff', () => {
    // Why soft and not a hard cut-off at one depth: with a hard one a station 0.1 mm past the line would stand up
    // as a ridge beside one 0.1 mm inside it. Here every 0.1 mm of gap changes the share by at most 1.5 %.
    expect(reach01(0)).toBe(1);
    expect(reach01(SUPPORT.reachFullM)).toBe(1);
    expect(reach01(SUPPORT.reachM)).toBe(0);
    expect(reach01(Infinity)).toBe(0);
    expect(reach01(NaN)).toBe(0);
    for (let g = 0; g < .012; g += .0001) {
      expect(reach01(g)).toBeGreaterThanOrEqual(reach01(g + .0001));
      expect(reach01(g) - reach01(g + .0001)).toBeLessThan(.015);
    }
    /** Stock whose two stations beyond the aim stand `gapM` off the face, struck with and without the lower die. */
    const strains = (gapM: number) => {
      const shape = forge.createStock(STOCK);
      shape.offset[2 * 31 + 1] = gapM;
      shape.offset[2 * 32 + 1] = gapM;
      const other = copy(shape);
      const blow: StrikeInput = { atM: centreOf(shape, 30), rollRad: 0, energyJ: 60, hammer: 'face' };
      const rest = restOf(shape);
      expect(rest.clearanceM[31]).toBeCloseTo(gapM, 6);
      return {
        bounded: forge.applyStrike(shape, uniformState(HOT), { ...blow, rest }, STOCK.carbonPct).strain,
        m1: forge.applyStrike(other, uniformState(HOT), blow, STOCK.carbonPct).strain,
      };
    };
    // 1.5 mm up: exactly the M1 strain, on every station.
    const near = strains(.0015);
    expect(near.bounded).toEqual(near.m1);
    // 6 mm up: part of it, and what it gives up the carried stations take.
    const mid = strains(.006);
    expect(mid.bounded[31]).toBeGreaterThan(0);
    expect(mid.bounded[31]! / mid.bounded[29]!).toBeLessThan(.7 * (mid.m1[31]! / mid.m1[29]!));
    expect(mid.bounded[30]).toBeGreaterThan(mid.m1[30]!);
    // 12 mm up, deeper than a blow reaches: none.
    const far = strains(.012);
    expect(far.bounded[31]).toBe(0);
    expect(far.bounded[32]).toBe(0);
    expect(far.m1[31]).toBeGreaterThan(.05);
  });

  it('along the horn the bar spreads: at equal energy it widens more and lengthens less than on the face', () => {
    // Slid over the horn, the level bar rests on the crown at its free end; the blow lands there.
    const onHorn = forge.createStock(STOCK), onFace = forge.createStock(STOCK);
    const hornPose: BarPose = { ...ANVIL_HOME, x: -.6 };
    const hornRest = restOf(onHorn, hornPose);
    expect(SUPPORT_KINDS[hornRest.support[N - 1]!]).toBe('horn');
    expect(hornRest.contact01[N - 1]).toBeGreaterThan(0);
    const atM = centreOf(onHorn, N - 1);
    const blow = (shape: BilletShape, rest: StrikeInput['rest'], hammer: HammerKind) =>
      forge.applyStrike(shape, uniformState(HOT), { atM, rollRad: 0, energyJ: 90, hammer, rest }, STOCK.carbonPct);
    blow(onHorn, hornRest, 'face');
    blow(onFace, restOf(onFace), 'face');
    const wider = (shape: BilletShape) => extents(shape, N - 1).u - STOCK.widthM;
    const longer = (shape: BilletShape) => lengthOf(shape) - STOCK.lengthM;
    // Measured: horn +3.8 mm wide, +0.6 mm long; face +2.3 mm wide, +1.6 mm long.
    expect(wider(onHorn)).toBeGreaterThan(wider(onFace) * 1.4);
    expect(longer(onHorn)).toBeLessThan(longer(onFace) * .6);
    expect(longer(onHorn)).toBeGreaterThan(0);
    expect(forge.volumeM3(onHorn)).toBeCloseTo(STOCK.lengthM * STOCK.widthM * STOCK.thicknessM, 10);
  });

  it('the horn changes only where the strain goes: the share in length is the horn share, for either hammer', () => {
    for (const hammer of ['face', 'peen'] as HammerKind[]) {
      const share = (kind: 'face' | 'horn') => {
        const shape = forge.createStock(STOCK);
        // The same flat contact with only the name of the surface changed, so nothing but the share differs.
        const rest = restOf(shape);
        rest.support.fill(SUPPORT_KINDS.indexOf(kind));
        const result = forge.applyStrike(shape, uniformState(HOT), { atM: centreOf(shape, 30), rollRad: 0, energyJ: 40, hammer, rest }, STOCK.carbonPct);
        return Math.log(shape.ds[30]! / (STOCK.lengthM / N)) / result.strain[30]!;
      };
      expect(share('face')).toBeCloseTo(HAMMERS[hammer].elongation, 4);
      expect(share('horn')).toBeCloseTo(HAMMERS[hammer].hornElongation, 4);
      expect(HAMMERS[hammer].hornElongation).toBeLessThan(HAMMERS[hammer].elongation);
    }
  });

  it('a rest that does not describe this bar is ignored: the blow is the M1 strike', () => {
    const plain = forge.createStock(STOCK), odd = forge.createStock(STOCK);
    const blow: StrikeInput = { atM: .2, rollRad: 0, energyJ: 50, hammer: 'face' };
    const short = { held: 'tang' as const, clearanceM: new Float32Array(3), contact01: new Float32Array(3), support: new Uint8Array(3) };
    expect(forge.applyStrike(odd, uniformState(HOT), { ...blow, rest: short }, STOCK.carbonPct))
      .toStrictEqual(forge.applyStrike(plain, uniformState(HOT), blow, STOCK.carbonPct));
    expect(odd.section).toEqual(plain.section);
  });
});
