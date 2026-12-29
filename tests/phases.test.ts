/** The phase model's building blocks (docs/13 §1). */
import { describe, expect, it } from 'vitest';
import { BILLET, TEMP_K } from '../src/contracts/constants';
import { createBar } from '../src/sim/bar';
import {
  createPhases, criticalK, hvMartensite, hvSoftAt, hvToHrc, jmak, magneticFraction, oxideFromP, stationHV, stepPhases,
  temperRetained, tStartS,
} from '../src/sim/phases';
import { stockSummary } from '../src/sim/geometry';
import { METALLURGY } from '../src/sim/tuning';

const N = BILLET.stations;
const air = { submerged: null, flatPlunge: false, realDamage: false };

/** A temperature path as (surface K at the end of the tick, tick length s) pairs. */
type Path = [number, number][];

/** Drives every station's surface along a path, core following, and returns the phases. */
function follow(carbonPct: number, path: Path) {
  const bar = createBar(stockSummary(), carbonPct);
  const phases = createPhases(N, carbonPct);
  const prev = new Float64Array(N);
  for (const [t, dt] of path) {
    prev.set(bar.surfaceK);
    bar.surfaceK.fill(t);
    bar.coreK.fill(t);
    stepPhases(phases, bar, prev, air, dt);
  }
  return { bar, phases };
}

const hold = (tK: number, seconds: number, dt = 0.05): Path =>
  Array.from({ length: Math.round(seconds / dt) }, () => [tK, dt]);
const ramp = (fromK: number, toK: number, seconds: number, dt = 0.05): Path => {
  const n = Math.max(1, Math.round(seconds / dt));
  return Array.from({ length: n }, (_, k) => [fromK + ((toK - fromK) * (k + 1)) / n, dt]);
};

describe('critical temperatures', () => {
  it('match the plan: Ac1 1000 K, Ac3 by Andrews, Ms by the two-point fit', () => {
    const mild = criticalK(0.2);
    const high = criticalK(0.8);
    expect(mild.ac1).toBe(1000);
    expect(mild.ac3).toBeCloseTo(1092, 0);
    expect(high.ac3).toBeCloseTo(1001, 0);
    expect(mild.ms).toBeCloseTo(724, 6);
    expect(high.ms).toBeCloseTo(496, 6);
    // High-carbon steel is fully austenite below the Curie point; mild steel is not.
    expect(high.ac3).toBeLessThan(TEMP_K.curie);
    expect(mild.ac3).toBeGreaterThan(TEMP_K.curie);
  });
});

describe('kinetics', () => {
  it('the C-curve has its nose at 820 K, about half a second for 0.8 % C and shorter for mild steel', () => {
    expect(tStartS(0.8, 820)).toBeCloseTo(0.45, 6);
    expect(tStartS(0.2, 820)).toBeCloseTo(0.15, 6);
    expect(tStartS(0.8, 700)).toBeGreaterThan(tStartS(0.8, 820));
    expect(tStartS(0.8, 950)).toBeGreaterThan(tStartS(0.8, 820));
    expect(tStartS(0.8, 100)).toBe(Infinity);
  });

  it('JMAK passes through 1 % at the start and 99 % at the finish', () => {
    expect(jmak(1)).toBeCloseTo(0.01, 3);
    expect(jmak(10)).toBeCloseTo(0.99, 2);
    expect(jmak(0)).toBe(0);
  });

  it('additivity: one isothermal hold gives the same pearlite in long or short ticks', () => {
    const path = [...hold(1100, 5), ...ramp(1100, 900, 0.05)];
    const coarse = follow(0.8, [...path, ...hold(900, 4, 0.5)]);
    const fine = follow(0.8, [...path, ...hold(900, 4, 0.01)]);
    // The holds use different tick lengths; the fraction left must agree.
    const a = coarse.phases.austenite[20]!;
    const b = fine.phases.austenite[20]!;
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1);
    expect(Math.abs(a - b)).toBeLessThan(0.02);
  });

  it('Koistinen–Marburger: incremental cooling equals the closed form, and reheating below Ms adds nothing', () => {
    const ms = criticalK(0.8).ms;
    // So fast that nothing diffuses: austenite straight into the martensite range.
    const quenched = follow(0.8, [...hold(1100, 5), ...ramp(1100, 400, 0.05), ...ramp(400, 300, 1)]);
    const expected = 1 - Math.exp(-METALLURGY.kmAlpha * (ms - 300));
    const m = quenched.phases.martensite[20]!;
    const a = quenched.phases.austenite[20]!;
    expect(m / (m + a)).toBeCloseTo(expected, 2);
    const again = follow(0.8, [...hold(1100, 5), ...ramp(1100, 400, 0.05), ...ramp(400, 300, 1), ...ramp(300, 450, 1), ...ramp(450, 300, 1)]);
    expect(again.phases.martensite[20]!).toBeCloseTo(m, 4);
  });

  it('austenite forms fast far above Ac1 and only partly in the intercritical range of mild steel', () => {
    expect(follow(0.8, hold(1050, 5)).phases.austenite[0]!).toBeGreaterThan(0.99);
    expect(follow(0.8, hold(1150, 1)).phases.austenite[0]!).toBeGreaterThan(0.99);
    const mild = follow(0.2, hold(1050, 30)).phases.austenite[0]!;
    expect(mild).toBeGreaterThan(0.4);
    expect(mild).toBeLessThan(0.6);
    expect(follow(0.8, hold(990, 30)).phases.austenite[0]!).toBe(0);
  });
});

describe('hardness', () => {
  it('converts HV to HRC through the E140 points and extends below 20 HRC', () => {
    expect(hvToHrc(238)).toBe(20);
    expect(hvToHrc(513)).toBe(50);
    expect(hvToHrc(832)).toBe(65);
    expect(hvToHrc(2000)).toBe(68);
    expect(hvToHrc(200)).toBeCloseTo(20 - 0.158 * 38, 6);
  });

  it('martensite hardness rises with carbon and levels off', () => {
    expect(hvMartensite(0.2)).toBeCloseTo(489, 0);
    expect(hvMartensite(0.8)).toBeCloseTo(921, 0);
    expect(hvMartensite(1.2)).toBe(hvMartensite(METALLURGY.martensiteMaxC));
  });

  it('pearlite is harder the colder it forms, and bainite harder still', () => {
    const ms = criticalK(0.8).ms;
    expect(hvSoftAt(0.8, 1000, ms)).toBeCloseTo(190, 0);
    expect(hvSoftAt(0.8, 900, ms)).toBeGreaterThan(hvSoftAt(0.8, 950, ms));
    expect(hvSoftAt(0.8, 820, ms)).toBeCloseTo(421, 0);
    expect(hvSoftAt(0.8, 550, ms)).toBeGreaterThan(hvSoftAt(0.8, 820, ms));
  });

  it('tempering only softens, and softens low-carbon martensite less', () => {
    let last = 1;
    for (let p = 7000; p <= 23500; p += 250) {
      const g = temperRetained(p);
      expect(g).toBeLessThanOrEqual(last);
      last = g;
    }
    expect(temperRetained(8000)).toBe(1);
    expect(temperRetained(23000)).toBe(0);
    expect(temperRetained(10531, 0.2)).toBeGreaterThan(temperRetained(10531, 0.8));
  });

  it('fresh stock is annealed: soft, rising with carbon, far below file-hard', () => {
    const mild = createPhases(N, 0.2);
    const high = createPhases(N, 0.8);
    expect(hvToHrc(stationHV(high, 0, 0.8))).toBeGreaterThan(hvToHrc(stationHV(mild, 0, 0.2)));
    expect(hvToHrc(stationHV(high, 0, 0.8))).toBeLessThan(20);
  });
});

describe('the magnet and the oxide film', () => {
  it('ferrite pulls below Curie, austenite never does', () => {
    expect(magneticFraction(0, 293)).toBe(1);
    expect(magneticFraction(0, TEMP_K.curie)).toBe(0);
    expect(magneticFraction(1, 900)).toBe(0);
    expect(magneticFraction(0.5, 900)).toBeCloseTo(0.5, 6);
  });

  it('the film runs from bright to scaled over as the parameter grows', () => {
    expect(oxideFromP(0)).toBe(0);
    expect(oxideFromP(8000)).toBe(0);
    expect(oxideFromP(12500)).toBe(1);
    expect(oxideFromP(10250)).toBeCloseTo(0.5, 6);
  });
});

/** Austenitized at 1100 K, then cooled to room temperature at a constant rate. */
const cooledAt = (carbonPct: number, rateKs: number) =>
  follow(carbonPct, [...hold(1100, 20), ...ramp(1100, 293, 807 / rateKs, Math.min(0.02, 2 / rateKs))]);
const hrcAt = (phases: ReturnType<typeof follow>['phases'], carbonPct: number, i = 20) =>
  hvToHrc(stationHV(phases, i, carbonPct));
/** As hardened: austenitized and cooled far faster than the critical rate. */
const quenched: Path = [...hold(1100, 20), ...ramp(1100, 293, 0.8, 0.002)];

describe('review fixes: hardenability, tempering (M5 review)', () => {
  it('eutectoid steel cooled below ~35 K/s is pearlite; martensite needs well over 70 K/s', () => {
    expect(cooledAt(0.8, 20).phases.martensite[20]).toBeLessThan(0.01);
    expect(cooledAt(0.8, 35).phases.martensite[20]).toBeLessThan(0.05);
    expect(cooledAt(0.8, 70).phases.martensite[20]).toBeLessThan(0.5);
    expect(cooledAt(0.8, 140).phases.martensite[20]).toBeGreaterThan(0.7);
    expect(cooledAt(0.8, 400).phases.martensite[20]).toBeGreaterThan(0.85);
  });

  it('martensite does not inherit tempering from a hold before it formed: mild steel from 1045 K or 1050 K', () => {
    // Mild steel is intercritical here (Ac3 1092 K): about half austenite either way.
    const from = (k: number) => follow(0.2, [...hold(k, 30), ...ramp(k, 293, 0.6, 0.002)]).phases;
    const a = from(1045);
    const b = from(1050);
    expect(Math.abs(hrcAt(a, 0.2) - hrcAt(b, 0.2))).toBeLessThan(3);
  });

  it('a slack quench: martensite formed after a pearlite hold is untempered', () => {
    // Hold just below the nose until a little over half the austenite is pearlite, then quench the rest.
    const holdS = tStartS(0.8, 760) * 5.2;
    const { phases } = follow(0.8, [...hold(1100, 20), ...ramp(1100, 760, 0.3, 0.002), ...hold(760, holdS, 0.01), ...ramp(760, 293, 0.5, 0.002)]);
    expect(phases.martensite[20]).toBeGreaterThan(0.25);
    expect(phases.martensite[20]).toBeLessThan(0.6);
    // The last of the quench leaves a sliver of P, short of where tempering starts to soften.
    expect(phases.temperP[20]).toBeLessThan(METALLURGY.temperCurve[0]![0]);
    expect(hrcAt(phases, 0.8)).toBeGreaterThan(50);
  });

  // 1 h tempers of water-quenched 1095-class steel, HRC (lead's review figures, docs/13 §1.7), which `temperCurve` is
  // fitted to. At ±3 HRC this let the austenite a quench keeps put the whole table up to 2.3 HRC off (review of round 6).
  const ONE_HOUR: [number, number][] = [[200, 62.5], [300, 56], [400, 50], [500, 44], [600, 36]];
  it.each(ONE_HOUR)('a 1 h temper at %i °C gives %f HRC', (celsius, hrc) => {
    const { phases } = follow(0.8, [...quenched, ...hold(celsius + 273, 3600, 5)]);
    expect(Math.abs(hrcAt(phases, 0.8) - hrc)).toBeLessThanOrEqual(0.5);
  });

  it('what the quench kept softens with the rest: the longer and hotter the temper, the softer, from the first minute on', () => {
    let last = hrcAt(follow(0.8, quenched).phases, 0.8);
    for (const [celsius, seconds] of [[200, 60], [220, 60], [240, 60], [275, 60], [305, 60], [340, 60], [340, 3600], [600, 3600]] as const) {
      const hrc = hrcAt(follow(0.8, [...quenched, ...hold(celsius + 273, seconds, 0.5)]).phases, 0.8);
      expect(hrc, `${seconds} s at ${celsius} °C`).toBeLessThan(last);
      last = hrc;
    }
  });

  it('a short tempering heat never softens hardened steel below normalized', () => {
    const normalized = hrcAt(follow(0.8, [...hold(1100, 20), ...ramp(1100, 293, 160, 0.5)]).phases, 0.8);
    for (const tK of [700, 800, 900, 950, 995]) {
      for (const seconds of [10, 60, 600]) {
        const { phases } = follow(0.8, [...quenched, ...hold(tK, seconds, 0.5)]);
        expect(hrcAt(phases, 0.8), `${seconds} s at ${tK} K`).toBeGreaterThanOrEqual(normalized - 0.5);
      }
    }
  });
});
