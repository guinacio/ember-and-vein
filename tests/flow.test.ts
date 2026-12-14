/** Strike v2 phase A (docs/17 §3, §10 A): the extended flow law, the friction hill and the steel's working floor. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, HammerKind } from '../src/contracts/billet';
import { BILLET, STEELS, STOCK, forgeFloorK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { frictionHill, dieOf } from '../src/forge/dies';
import { REF_STRAIN_RATE, carbonFade, flowStressPa, rateSensitivity, strikeStrainRate } from '../src/forge/flow';
import { dimensions } from '../src/forge/patterns';
import { minWidth } from '../src/forge/shape';
import { FLOW, STRIKE } from '../src/forge/tuning';

const N = BILLET.stations;
const MILD = STEELS.mild.carbonPct, HIGH = STEELS.highCarbon.carbonPct;

const uniform = (tempK: number, wh = 0): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N).fill(wh),
});

/** The law before phase A, docs/07 §3.2. */
const before = (tempK: number, wh: number, c: number) =>
  320e6 * (1 + 0.9 * c) * (1 + 0.45 * wh) * Math.exp(-4.2 * Math.min(Math.max((tempK - 650) / 850, 0), 1.15));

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

describe('the extended flow law', () => {
  it('without a rate the rate factor is exactly 1, and mild steel stays within 8 % of the old law from 850 to 1500 K', () => {
    for (let t = 850; t <= 1500; t += 5) {
      for (const wh of [0, 0.5]) {
        const now = flowStressPa(t, wh, MILD);
        expect(flowStressPa(t, wh, MILD, REF_STRAIN_RATE)).toBe(now);
        expect(Math.abs(now / before(t, wh, MILD) - 1), `${t} K`).toBeLessThan(0.08);
      }
    }
    // A rate that is not a number is no rate.
    expect(flowStressPa(1200, 0, MILD, Number.NaN)).toBe(flowStressPa(1200, 0, MILD));
  });

  it('carbon steepens the curve: high-carbon is stiffer than mild below about 1350 K and softer above', () => {
    const ratio = (t: number) => flowStressPa(t, 0, HIGH) / flowStressPa(t, 0, MILD);
    let cross = NaN;
    for (let t = 1200; t <= 1500; t += 1) {
      if (ratio(t) <= 1) {
        cross = t;
        break;
      }
    }
    expect(cross).toBeGreaterThanOrEqual(1340);
    expect(cross).toBeLessThanOrEqual(1360);
    for (const t of [700, 850, 1000, 1200, 1300]) expect(ratio(t), `${t} K`).toBeGreaterThan(1);
    for (const t of [1400, 1450, 1500]) expect(ratio(t), `${t} K`).toBeLessThan(1);
    // It stiffens fast as it cools: a third stiffer than mild at its floor, where it was 46 % stiffer at every heat.
    expect(ratio(1000)).toBeGreaterThan(1.25);
    expect(ratio(1000)).toBeLessThan(1.4);
    expect(carbonFade(900)).toBe(1);
    expect(carbonFade(1500)).toBeCloseTo(FLOW.carbonFadeHot, 12);
  });

  it('a faster blow meets stiffer steel, and hot steel cares more', () => {
    expect(rateSensitivity(800)).toBeCloseTo(0.02, 12);
    expect(rateSensitivity(1250)).toBeCloseTo(0.17, 12);
    expect(rateSensitivity(1450)).toBeCloseTo(0.17, 12);
    const gain = (t: number) => flowStressPa(t, 0, MILD, 4 * REF_STRAIN_RATE) / flowStressPa(t, 0, MILD);
    expect(gain(850)).toBeGreaterThan(1);
    expect(gain(1300)).toBeGreaterThan(gain(850));
    expect(gain(1300)).toBeCloseTo(4 ** 0.17, 9);
    // The reference is a heavy blow on stock: v = √(2E/m), over the stock's thickness.
    expect(strikeStrainRate(90, STOCK.thicknessM)).toBe(REF_STRAIN_RATE);
    expect(strikeStrainRate(90, STOCK.thicknessM / 4)).toBeCloseTo(4 * REF_STRAIN_RATE, 9);
  });
});

describe('the strike with the extended law', () => {
  const blow = (tempK: number, hammer: HammerKind, c = MILD) => {
    const result = forge.applyStrike(forge.createStock(STOCK), uniform(tempK), { atM: 0.15, rollRad: 0, energyJ: 90, hammer }, c);
    return { peak: result.peakStrain, moved: result.strain.reduce((sum, e) => sum + e, 0) };
  };

  it('a heavy blow at 1400 K moves more than at 1300 K on stock, for either hammer (the old cap made them equal)', () => {
    // The face: more under the aim (measured 0.183 against 0.308) and over the whole footprint.
    expect(blow(1400, 'face').peak).toBeGreaterThan(blow(1300, 'face').peak * 1.5);
    expect(blow(1400, 'face').moved).toBeGreaterThan(blow(1300, 'face').moved * 1.5);
    // The peen is narrow, so the 0.35 cap still holds it under the aim from about 1280 K; its flanks take more
    // (measured: the footprint's strain 0.820 at 1300 K, 0.903 at 1400 K). Before phase A both were 0.25 at the aim.
    expect(blow(1400, 'peen').moved).toBeGreaterThan(blow(1300, 'peen').moved * 1.05);
    for (const hammer of ['face', 'peen'] as const) expect(blow(1400, hammer).peak).toBeLessThanOrEqual(STRIKE.maxStrain);
  });

  it('a face blow on mild stock moves about what it did before phase A: the raised efficiency pays the hill', () => {
    // Measured before phase A (docs/17 §2.1): thickness after one 90 J face blow on 24 mm stock. Now 23.10, 21.53 and
    // 19.99 mm; mild steel is 6 % stiffer at 1000 K and 1 % at 1200 K than it was (`FLOW.sigma0Pa`).
    for (const [tempK, mm, low] of [[1000, 23.0, 0.88], [1200, 21.42, 0.95], [1300, 19.92, 0.97]] as const) {
      const shape = forge.createStock(STOCK);
      forge.applyStrike(shape, uniform(tempK), { atM: 0.15, rollRad: 0, energyJ: 90, hammer: 'face' }, MILD);
      const lost = 24 - dimensions(shape, 24).height * 1000;
      expect(lost / (24 - mm), `${tempK} K`).toBeGreaterThan(low);
      expect(lost / (24 - mm), `${tempK} K`).toBeLessThan(1.03);
    }
  });

  it('the friction hill: equal blows strain a section less the thinner it is, at the same area', () => {
    // A 30 × 6 mm blade's area, forged from 12 mm thick down; below 4 mm the 3 mm floor (kept until phase C) cuts in.
    const area = 0.03 * 0.006;
    let last = Infinity;
    for (const mm of [12, 10, 8, 7, 6, 5, 4]) {
      const h = mm / 1000;
      const shape = forge.createStock({ lengthM: 0.3, widthM: area / h, thicknessM: h });
      const e = forge.applyStrike(shape, uniform(1250), { atM: 0.15, rollRad: 0, energyJ: 90, hammer: 'face' }, MILD).peakStrain;
      expect(e, `${mm} mm`).toBeLessThan(last);
      last = e;
    }
    // The pressure the die needs, hill and rate together, rises all the way down to a millimetre.
    let pressure = 0;
    for (let mm = 12; mm >= 1; mm -= 0.5) {
      const h = mm / 1000;
      const p = frictionHill(dieOf('face'), area / h, h) * flowStressPa(1250, 0, MILD, strikeStrainRate(90, h));
      expect(p, `${mm} mm`).toBeGreaterThan(pressure);
      pressure = p;
    }
    // docs/17 §3: stock under the face 1.25, a 6 mm blade 2.25, a 3 mm blade 3.5.
    expect(frictionHill(dieOf('face'), 0.024, 0.024)).toBeCloseTo(1.25, 12);
    expect(frictionHill(dieOf('face'), 0.03, 0.006)).toBeCloseTo(2.25, 12);
    expect(frictionHill(dieOf('face'), 0.03, 0.003)).toBeCloseTo(3.5, 12);
  });

  it('no section goes below 0.5 mm in 1,000 seeded blows, for either steel and up to a yellow heat', () => {
    for (const c of [MILD, HIGH]) {
      const shape = forge.createStock(STOCK);
      const rand = rng(c === MILD ? 11 : 12);
      const state = uniform(1200);
      for (let k = 0; k < 1000; k++) {
        for (let i = 0; i < N; i++) {
          state.surfaceK[i] = 800 + rand() * 700;
          state.coreK[i] = state.surfaceK[i]! - rand() * 80;
        }
        forge.applyStrike(shape, state, {
          atM: rand() * forge.lengthM(shape), rollRad: rand() * Math.PI * 2, energyJ: 15 + rand() * 75,
          hammer: rand() < 0.5 ? 'face' : 'peen',
        }, c);
      }
      for (let i = 0; i < N; i++) expect(minWidth(shape.section, i * BILLET.radial * 2)).toBeGreaterThan(0.0005);
    }
  });

  it('flags a blow cold below the steel’s own floor', () => {
    const blow = { atM: 0.15, rollRad: 0, energyJ: 60, hammer: 'face' as const };
    const at = (tempK: number, c: number) => forge.applyStrike(forge.createStock(STOCK), uniform(tempK), blow, c).cold;
    for (const c of [MILD, HIGH]) {
      expect(at(forgeFloorK(c) - 1, c)).toBe(true);
      expect(at(forgeFloorK(c) + 1, c)).toBe(false);
    }
    // 950 K: workable mild steel, too cold for high-carbon.
    expect(at(950, MILD)).toBe(false);
    expect(at(950, HIGH)).toBe(true);
  });
});
