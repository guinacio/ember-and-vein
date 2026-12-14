/** Strike v2 phase C (docs/17 §4, §10 C): the damage law and the parting rule, in the forge. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeRest } from '../src/contracts/billet';
import { BILLET, forgeFloorK, STEELS, STOCK } from '../src/contracts/constants';
import { SUPPORT_KINDS } from '../src/contracts/handling';
import { forge } from '../src/forge';
import { extentAlong, stationAt } from '../src/forge/bench';
import { bendDamage, coldDuctility, damageOf, ductility, hotDuctility, tension } from '../src/forge/fracture';
import { FRACTURE, PART, STRIKE } from '../src/forge/tuning';
import { PARTING_WEB_M } from '../src/game/guidance';

const N = BILLET.stations;
const MILD = STEELS.mild.carbonPct;
const HC = STEELS.highCarbon.carbonPct;
const FACE = SUPPORT_KINDS.indexOf('face');
const HARDY = SUPPORT_KINDS.indexOf('hardy');

const held = (tempK: number, crack = 0): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N),
  crack: new Float32Array(N).fill(crack),
});
const peen = (atM: number, energyJ = 90, rest?: StrikeRest): StrikeInput =>
  ({ atM, rollRad: 0, energyJ, hammer: 'peen', die: { yawRad: 0 }, ...(rest ? { rest } : {}) });
const face = (atM: number, energyJ = 90): StrikeInput => ({ atM, rollRad: 0, energyJ, hammer: 'face', die: { yawRad: 0 } });
const thickness = (shape: BilletShape, i: number) => extentAlong(shape, i, 0, 1);
/** A flat bar `thicknessM` thick, the stock's width. */
const plate = (thicknessM: number) => forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM });
const flatOn = (support: number): StrikeRest => ({
  held: 'tang', clearanceM: new Float32Array(N), contact01: new Float32Array(N).fill(1), support: new Uint8Array(N).fill(support),
});

/** Face blows at one spot at a held heat, the crack summed as the worker sums it, until it reaches 1: the count. */
function blowsToCrack(tempK: number, carbonPct: number, most: number): number {
  const shape = forge.createStock(STOCK);
  const state = held(tempK);
  for (let n = 1; n <= most; n++) {
    const result = forge.applyStrike(shape, state, face(0.2), carbonPct);
    for (let i = 0; i < N; i++) state.crack![i] = Math.min(1, state.crack![i]! + result.damage![i]!);
    if (state.crack!.some((c) => c >= 1)) return n;
  }
  return Infinity;
}

describe('ductility (docs/17 §4.2, on the 1000 K high-carbon floor of docs/16 Decisions 3)', () => {
  it('reads the table: full above the floor, the ramp over the 150 K below it, the blue dip', () => {
    expect(hotDuctility(MILD)).toBeCloseTo(5.5, 12);
    expect(hotDuctility(HC)).toBeCloseTo(4.0, 12);
    expect(coldDuctility(MILD)).toBeCloseTo(0.98, 12);
    expect(coldDuctility(HC)).toBeCloseTo(0.32, 12);
    expect(forgeFloorK(HC)).toBe(1000);
    const table: [number, number, number][] = [
      [700, 0.588, 0.192], [850, 5.5, 0.32], [1000, 5.5, 4.0], [1100, 5.5, 4.0], [1300, 5.5, 4.0],
    ];
    for (const [k, mild, hc] of table) {
      expect(ductility(k, MILD), `mild ${k} K`).toBeCloseTo(mild, 3);
      expect(ductility(k, HC), `high-carbon ${k} K`).toBeCloseTo(hc, 3);
    }
    // Half way down the ramp: cold + (hot − cold) / 4.
    expect(ductility(forgeFloorK(HC) - 75, HC)).toBeCloseTo(0.32 + 3.68 / 4, 9);
  });

  it('is monotone in temperature above the blue range, and lower for high-carbon at every heat below 1100 K', () => {
    for (const c of [MILD, HC]) {
      for (let k = FRACTURE.blueToK + 1; k < 1600; k += 5) expect(ductility(k + 5, c), `${c} % at ${k} K`).toBeGreaterThanOrEqual(ductility(k, c));
    }
    for (let k = 250; k < 1100; k += 5) expect(ductility(k, HC), `${k} K`).toBeLessThan(ductility(k, MILD));
  });

  it('falls with work hardening, burning, coarse grain and martensite', () => {
    const sound = ductility(1200, MILD);
    expect(ductility(1200, MILD, 1)).toBeCloseTo(sound * 0.4, 9);
    expect(ductility(1200, MILD, 0, 0.5)).toBeCloseTo(sound * 0.25, 9);
    expect(ductility(1200, MILD, 0, 0, 3)).toBeCloseTo(sound / 1.5, 9);
    expect(ductility(1200, MILD, 0, 0, 1, 1)).toBeCloseTo(sound * 0.05, 9);
    // Burnt through, it still divides by a number; nonsense state is sound steel.
    expect(ductility(1200, MILD, 0, 1)).toBe(FRACTURE.minDuctility);
    expect(ductility(1200, MILD, NaN, NaN, NaN, NaN)).toBe(sound);
  });
});

describe('tension (docs/17 §4.2)', () => {
  it('is small in supported compression, and grows on a thin section spread wide and on a neck', () => {
    // Stock under the face: square, no neighbours thicker.
    expect(tension(0.5, 0.024, 0.024, 5.76e-4, 5.76e-4)).toBeCloseTo(FRACTURE.tau0, 12);
    // A 3 mm plate 48 mm wide spreading under the face (aspect 16): the edge term in full, times the spread share.
    expect(tension(0.5, 0.048, 0.003, 1.44e-4, 1.44e-4)).toBeCloseTo(FRACTURE.tau0 + 0.5, 12);
    // A neck at half its neighbour's section, drawn by the peen across (a 0.72).
    expect(tension(0.72, 0.024, 0.024, 2.88e-4, 5.76e-4)).toBeCloseTo(FRACTURE.tau0 + 0.72 * 0.5, 12);
    expect(damageOf(0.2, 0.5, 4)).toBeCloseTo(0.025, 12);
    expect(damageOf(0, 0.5, 4)).toBe(0);
    expect(bendDamage(0.4, 2)).toBeCloseTo(0.1, 12);
  });
});

describe('damage per blow (docs/17 §10 C)', () => {
  it('every blow on the bar carries its damage, and only stations it worked take any', () => {
    const shape = forge.createStock(STOCK);
    const result = forge.applyStrike(shape, held(1200), face(0.15), MILD);
    expect(result.damage).toBeInstanceOf(Float32Array);
    expect(result.damage!.length).toBe(N);
    for (let i = 0; i < N; i++) {
      if (result.strain[i] === 0) expect(result.damage![i]).toBe(0);
      else expect(result.damage![i]).toBeGreaterThan(0);
    }
    // A dead blow still says the law ran: zeros, so the worker does not fall back on its old law.
    const dead = forge.applyStrike(forge.createStock(STOCK), held(1200), face(0.15, 0), MILD);
    expect(Array.from(dead.damage!)).toEqual(new Array(N).fill(0));
  });

  it('at 800 K high-carbon steel reaches damage 1 in fewer blows than mild steel (the 2.5 finding reversed)', () => {
    // Measured: high-carbon 162 blows; mild is still at 0.74 after 400 (the old law: 45 against 31).
    const hc = blowsToCrack(800, HC, 400);
    const mild = blowsToCrack(800, MILD, 400);
    expect(hc).toBeLessThan(200);
    expect(hc).toBeLessThan(mild);
  });

  it('at 900 K mild steel forged to 3 mm stays under damage 0.3: hot work does not crack', () => {
    // Measured: 95 blows to 3 mm, damage 0.113.
    const shape = forge.createStock(STOCK);
    const state = held(900);
    let blows = 0;
    while (thickness(shape, stationAt(shape, 0.2)) > STRIKE.minThicknessM && blows < 400) {
      const result = forge.applyStrike(shape, state, face(0.2), MILD);
      for (let i = 0; i < N; i++) state.crack![i] = Math.min(1, state.crack![i]! + result.damage![i]!);
      blows++;
    }
    expect(thickness(shape, stationAt(shape, 0.2))).toBeLessThanOrEqual(STRIKE.minThicknessM);
    expect(Math.max(...state.crack!)).toBeLessThan(0.3);
  });

  it('a set-down hinge off the blow bends its station open: cold, the damage is far larger', () => {
    // A thin tip hovering over the face, resting toward the tongs only: a cantilever hinges behind the blow.
    const shape = plate(0.004);
    const rest = flatOn(FACE);
    for (let i = 40; i < N; i++) rest.clearanceM[i] = 0.004 * (i - 39);
    const hinged = (tempK: number) => {
      const result = forge.applyStrike(structuredClone(shape), held(tempK), { ...face(forge.lengthM(shape) - 0.003, 30), rest }, HC);
      expect(result.setDownM).toBeGreaterThan(0);
      return result;
    };
    const hot = hinged(1300), cold = hinged(700);
    // The hinge's station is not under the hammer, yet it takes damage.
    const hingeAt = (r: typeof hot) => r.damage!.findIndex((d, i) => d > 0 && r.strain[i] === 0);
    expect(hingeAt(cold)).toBeGreaterThanOrEqual(39);
    expect(cold.damage![hingeAt(cold)]!).toBeGreaterThan(5 * hot.damage![hingeAt(cold)]!);
  });
});

describe('parting (docs/17 §4.3–4.4)', () => {
  it('the peen parts a web driven under 1.2 mm: through, at the thinnest station under the die', () => {
    const shape = plate(0.0016);
    const before = forge.volumeM3(shape);
    const result = forge.applyStrike(shape, held(1300), peen(0.15), MILD);
    expect(result.partCause).toBe('through');
    expect(result.partAt).toBe(stationAt(shape, 0.15));
    expect(thickness(shape, result.partAt!)).toBeLessThan(PART.throughM);
    // The forge reports the part and leaves the cut to the game; the blow keeps volume.
    expect(forge.volumeM3(shape)).toBeCloseTo(before, 12);
    // Turned along the bar the peen is still narrow, and parts too.
    const along = forge.applyStrike(plate(0.0016), held(1300), { ...peen(0.15), die: { yawRad: Math.PI / 2 } }, MILD);
    expect(along.partCause).toBe('through');
  });

  it('the face does not part a thin plate: its 30 mm patch is no cutting edge, whatever the thickness', () => {
    const shape = plate(0.0016);
    for (let n = 0; n < 30; n++) {
      const result = forge.applyStrike(shape, held(1300), face(0.15), MILD);
      expect(result.partCause).toBeUndefined();
    }
    // The 3 mm no-op floor is gone (it moved), and the numerical floor holds.
    const i = stationAt(shape, 0.15);
    expect(thickness(shape, i)).toBeLessThan(0.0016);
    expect(thickness(shape, i)).toBeGreaterThan(PART.floorM * 0.999);
  });

  it('a hardy under the station parts it under the face', () => {
    const result = forge.applyStrike(plate(0.0016), held(1300), { ...face(0.15), rest: flatOn(HARDY) }, MILD);
    expect(result.partCause).toBe('through');
    const onFace = forge.applyStrike(plate(0.0016), held(1300), { ...face(0.15), rest: flatOn(FACE) }, MILD);
    expect(onFace.partCause).toBeUndefined();
  });

  it('fracture: a station whose crack and the blow\'s damage reach 1, reported whatever the Real damage setting', () => {
    const shape = plate(0.006);
    // A 6 mm plate struck at 700 K takes about 0.004 a blow.
    const result = forge.applyStrike(shape, held(700, 0.998), face(0.2), HC);
    expect(result.partCause).toBe('fracture');
    const at = result.partAt!;
    // The most damaged station: crack plus this blow's damage is highest there.
    for (let i = 0; i < N; i++) expect(result.damage![i]!).toBeLessThanOrEqual(result.damage![at]!);
    // A station the blow does not work does not fracture, however cracked.
    const far = held(700);
    far.crack![2] = 1;
    expect(forge.applyStrike(plate(0.006), far, face(0.2), HC).partCause).toBeUndefined();
  });

  it('through outranks a fracture in the same blow: cutting always parts', () => {
    const cracked = held(1300, 0.9999);
    const alone = forge.applyStrike(plate(0.006), cracked, peen(0.15), HC);
    expect(alone.partCause).toBe('fracture');
    const result = forge.applyStrike(plate(0.0016), cracked, peen(0.15), HC);
    expect(result.partCause).toBe('through');
  });

  it("the advice warns before the web parts: every key's web is above the parting thickness, under 3 mm", () => {
    // The table itself is measured in tests/parting-web.test.ts.
    for (const key of [1, 2, 3] as const) for (const web of Object.values(PARTING_WEB_M[key])) {
      expect(web).toBeGreaterThan(PART.throughM);
      expect(web).toBeLessThan(STRIKE.minThicknessM);
    }
  });
});
