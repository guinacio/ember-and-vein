/**
 * Phases of plain carbon steel per station (surface shell): austenite on heating, pearlite by Scheil additivity on
 * an isokinetic C-curve, Koistinen–Marburger martensite, Hollomon–Jaffe tempering, grain growth and normalizing,
 * quench cracks and warp. docs/13 §1 gives the model, its constants and their sources.
 *
 * Pure and deterministic: no allocation per step.
 */
import { TEMP_K } from '../contracts/constants';
import type { SteelPhases } from '../contracts/sim';
import type { BarState } from './bar';
import { clamp01 } from './steel';
import { METALLURGY as M } from './tuning';

export const PHASE_FIELDS = [
  'austenite', 'martensite', 'softHV', 'temperP', 'filmP', 'incubation', 'msLowK', 'peakAustenite', 'grain', 'normalized', 'warp',
] as const satisfies readonly (keyof SteelPhases)[];
export type PhaseField = (typeof PHASE_FIELDS)[number];

/** The worker's copy of `SteelPhases`, in doubles. */
export type PhaseState = Record<PhaseField, Float64Array>;

export interface CriticalK {
  ac1: number;
  ac3: number;
  ms: number;
}

export function criticalK(carbonPct: number): CriticalK {
  const c = Math.max(0, carbonPct);
  return {
    ac1: M.ac1K,
    ac3: Math.max(M.ac1K, M.ac3BaseK - M.ac3PerSqrtC * Math.sqrt(c)),
    ms: M.msBaseK - M.msPerC * c,
  };
}

const linear = ([base, perC]: readonly number[], c: number) => base! + perC! * c;

/** Coarse (annealed) pearlite and ferrite, HV. */
export const hvCoarse = (c: number) => linear(M.hvCoarse, c);

/** Untempered martensite, HV (Krauss 1999 fit, flat above the quadratic's peak). */
export function hvMartensite(carbonPct: number): number {
  const c = Math.min(Math.max(0, carbonPct), M.martensiteMaxC);
  const [a, b, q] = M.hvMartensite;
  return a + b * c + q * c * c;
}

/** Hardness (HV) of ferrite, pearlite or bainite that formed at temperature T. */
export function hvSoftAt(carbonPct: number, tK: number, msK: number): number {
  const coarse = hvCoarse(carbonPct);
  const fine = linear(M.hvFine, carbonPct);
  if (tK >= M.noseK) return coarse + (fine - coarse) * clamp01((M.coarseK - tK) / (M.coarseK - M.noseK));
  const bainite = linear(M.hvBainite, carbonPct);
  return fine + (bainite - fine) * clamp01((M.noseK - tK) / Math.max(1, M.noseK - msK));
}

/** Start of the diffusional transformation at T (s). Infinity far from the nose. */
export function tStartS(carbonPct: number, tK: number): number {
  const nose = M.noseLowS + (M.noseHighS - M.noseLowS) * clamp01((carbonPct - 0.2) / 0.6);
  const x = (tK - M.noseK) / M.noseWidthK;
  return x * x > 60 ? Infinity : nose * Math.exp(x * x);
}

/** Transformed fraction after a Scheil sum q (1 % at q = 1, 99 % at q = 10). */
export function jmak(q: number): number {
  return q > 0 ? 1 - Math.exp(-M.jmakK * Math.pow(q, M.jmakN)) : 0;
}

/** Share of martensite's hardness above coarse pearlite that is left after tempering to P. */
export function temperRetained(p: number, carbonPct: number = M.temperFullC): number {
  const curve = M.temperCurve;
  let g = 0;
  if (p <= curve[0]![0]) return 1;
  for (let k = 1; k < curve.length; k++) {
    const [p1, g1] = curve[k]!;
    if (p <= p1) {
      const [p0, g0] = curve[k - 1]!;
      g = g0 + ((g1 - g0) * (p - p0)) / (p1 - p0);
      break;
    }
  }
  return 1 - (1 - g) * Math.sqrt(clamp01(carbonPct / M.temperFullC));
}

/** Share of the austenite a quench kept that is left once the steel has tempered to P. */
const keptLeft = (p: number) => clamp01((M.keptGoneP - p) / (M.keptGoneP - M.keptBreaksFromP));

/** Raises a Hollomon–Jaffe parameter by `h` seconds at T, by equivalent time. */
function temperAt(prior: number, tK: number, h: number): number {
  const exponent = prior / tK - M.hjC;
  if (exponent >= 15) return prior; // more than 10^15 s at this temperature already
  const tEq = prior > 0 ? Math.pow(10, exponent) : 0;
  const next = tK * (M.hjC + Math.log10(tEq + h));
  return next > prior ? next : prior;
}

/** ASTM E140 (HV → HRC), extended linearly below 20 HRC as `SimSnapshot.hardnessHRC` documents. */
const E140: readonly (readonly [number, number])[] = [
  [238, 20], [266, 25], [302, 30], [345, 35], [392, 40], [446, 45], [513, 50], [595, 55], [697, 60], [746, 62],
  [800, 64], [832, 65], [865, 66], [900, 67], [940, 68],
];
const BELOW_20_PER_HV = 0.158;

export function hvToHrc(hv: number): number {
  if (hv <= E140[0]![0]) return E140[0]![1] - BELOW_20_PER_HV * (E140[0]![0] - hv);
  for (let k = 1; k < E140.length; k++) {
    const [h1, r1] = E140[k]!;
    if (hv <= h1) {
      const [h0, r0] = E140[k - 1]!;
      return r0 + ((r1 - r0) * (hv - h0)) / (h1 - h0);
    }
  }
  return E140.at(-1)![1];
}

/** Temper oxide film from the tempering parameter: 0 = bright … 1 = scaled over. */
export function oxideFromP(p: number): number {
  return clamp01((p - M.oxideStartP) / M.oxideSpanP);
}

/** The grain a station held at `tK` grows toward (it never shrinks by heat alone): 1 up to `grainK`, up to 4.5. */
export function grainTargetAt(tK: number): number {
  return 1 + M.grainSpan * clamp01((tK - M.grainK) / M.grainRangeK);
}

/** Ferromagnetic fraction: ferrite and martensite below the Curie point; austenite never. */
export function magneticFraction(austenite: number, tK: number): number {
  const t = clamp01((TEMP_K.curie - tK) / 40);
  return (1 - clamp01(austenite)) * t * t * (3 - 2 * t);
}

/** As-supplied stock: annealed, fine grain, no history. */
export function createPhases(n: number, carbonPct: number): PhaseState {
  const out = {} as PhaseState;
  for (const key of PHASE_FIELDS) out[key] = new Float64Array(n);
  out.softHV.fill(hvCoarse(carbonPct));
  out.msLowK.fill(criticalK(carbonPct).ms);
  out.grain.fill(1);
  return out;
}

/** Hardness of station i (HV), from its phases. `phosphorusHV`: what phosphorus adds to the part no quench hardened. */
export function stationHV(p: PhaseState, i: number, carbonPct: number, phosphorusHV = 0): number {
  return phaseHV(p.austenite[i]!, p.martensite[i]!, p.temperP[i]!, p.softHV[i]! + phosphorusHV, carbonPct);
}

/** The phase readings `settledHRC` needs, as a snapshot gives them. */
export type QuenchPhases = Readonly<Record<'austenite' | 'martensite' | 'temperP' | 'softHV' | 'msLowK', ArrayLike<number>>>;

/**
 * Round 3 (docs/16 Q1): the hardness (HRC) station i will have once it has cooled on to `toK`, the bath or the air,
 * by Koistinen–Marburger on the austenite it still holds, from the lowest it has been (`msLowK`) down. Exact for
 * the sim's own law while nothing else transforms: below about Ms − 60 K pearlite and bainite no longer start.
 */
export function settledHRC(p: QuenchPhases, i: number, carbonPct: number, toK: number): number {
  const a = p.austenite[i]!;
  const from = Math.min(p.msLowK[i]!, criticalK(carbonPct).ms);
  const left = from > toK ? a * Math.exp(-M.kmAlpha * (from - toK)) : a;
  return hvToHrc(phaseHV(left, p.martensite[i]! + a - left, p.temperP[i]!, p.softHV[i]!, carbonPct));
}

function phaseHV(a: number, m: number, temperP: number, softHV: number, carbonPct: number): number {
  const soft = Math.max(0, 1 - a - m);
  const coarse = hvCoarse(carbonPct);
  const tempered = coarse + (hvMartensite(carbonPct) - coarse) * temperRetained(temperP, carbonPct);
  return a * M.hvAustenite + m * tempered + soft * softHV;
}

const IN_AIR: PhaseEnv = { submerged: null, flatPlunge: false, realDamage: false };
/** Hours of the day for heat above the room's to fall to 1/e of itself in still air (`game/items/cooling.ts`). */
const COOLS_IN_H = 1 / 6;
/** One step of `restHours` (h), a minute: whole hours then fall into whole steps, and nine calls of one hour end as one of nine. */
const REST_STEP_H = 1 / 60;

/** Share of the heat above the room's left after `hours` of rest. */
export const restLeft = (hours: number): number => Math.exp(-hours / COOLS_IN_H);

/**
 * Hours of the day in which a bar lies in still air: it cools to the room's heat, and its steel turns as it does on the
 * way down (pearlite from a red heat, never the martensite of a quench). `prevK` is scratch.
 */
export function restHours(p: PhaseState, bar: BarState, prevK: Float64Array, hours: number): void {
  const steps = Math.round(hours / REST_STEP_H);
  const stepH = steps > 0 ? hours / steps : hours;
  for (let k = 0; k < Math.max(1, steps); k++) {
    if (Math.max(...bar.surfaceK, ...bar.coreK) - TEMP_K.ambient < 0.5) {
      // As cold as the room: the hours that are left change nothing.
      bar.surfaceK.fill(TEMP_K.ambient);
      bar.coreK.fill(TEMP_K.ambient);
      return;
    }
    const left = restLeft(stepH);
    prevK.set(bar.surfaceK);
    for (const shell of [bar.surfaceK, bar.coreK]) {
      for (let i = 0; i < bar.n; i++) shell[i] = TEMP_K.ambient + (shell[i]! - TEMP_K.ambient) * left;
    }
    stepPhases(p, bar, prevK, IN_AIR, stepH * 3600);
  }
}

export interface PhaseEnv {
  /** Fraction of each station under water or oil (no oxide film grows there), or null out of a quench. */
  submerged: Float64Array | null;
  /** The piece went into this quench flat. */
  flatPlunge: boolean;
  /** Real damage: existing cracks grow when quenched. */
  realDamage: boolean;
}

/** Martensite formed in the station being stepped (scratch, so stepping allocates nothing). */
let formed = 0;

function subStep(p: PhaseState, i: number, tK: number, h: number, c: number, k: CriticalK, inAir: boolean): void {
  let a = p.austenite[i]!;

  if (tK > k.ac1) {
    // Heating: austenite toward equilibrium; holding in the intercritical range: ferrite back toward it.
    const eq = k.ac3 > k.ac1 + 1 ? clamp01((tK - k.ac1) / (k.ac3 - k.ac1)) : 1;
    if (a < eq) {
      const tau = M.tauGammaS * Math.exp(-(tK - k.ac1) / M.tauGammaFallK);
      const dA = (eq - a) * (1 - Math.exp(-h / tau));
      const others = 1 - a; // soft + martensite, consumed in proportion
      if (others > 0) p.martensite[i] = Math.max(0, p.martensite[i]! * (1 - dA / others));
      a += dA;
      p.msLowK[i] = k.ms;
    } else if (a > eq) {
      const dA = (a - eq) * (1 - Math.exp(-h / M.tauFerriteS));
      const soft = Math.max(0, 1 - a - p.martensite[i]!);
      p.softHV[i] = (soft * p.softHV[i]! + dA * hvCoarse(c)) / (soft + dA);
      a -= dA;
    }
    p.incubation[i] = 0;
  } else if (a > 0) {
    // Below Ac1: diffusional decomposition by additivity.
    const ts = tStartS(c, tK);
    if (ts < Infinity) {
      const q0 = p.incubation[i]!;
      const q1 = q0 + h / ts;
      const f0 = jmak(q0);
      const frac = f0 < 1 ? (jmak(q1) - f0) / (1 - f0) : 1;
      const dA = a * frac;
      if (dA > 0) {
        const soft = Math.max(0, 1 - a - p.martensite[i]!);
        p.softHV[i] = (soft * p.softHV[i]! + dA * hvSoftAt(c, tK, k.ms)) / (soft + dA);
        a -= dA;
      }
      p.incubation[i] = q1;
    }
    // Below Ms: athermal martensite, incrementally Koistinen–Marburger.
    const low = p.msLowK[i]!;
    if (tK < k.ms && tK < low) {
      const dM = a * (1 - Math.exp(-M.kmAlpha * (Math.min(low, k.ms) - tK)));
      a -= dM;
      p.martensite[i] = p.martensite[i]! + dM;
      formed += dM;
    }
  }
  if (tK < p.msLowK[i]!) p.msLowK[i] = tK;
  p.austenite[i] = a;

  // Tempering, and the oxide film beside it. Hot austenite has nothing to temper, and its old film went to scale: both
  // start afresh. Austenite a quench kept stops neither, however much of it there is: it has been below Ms, and
  // `msLowK` is back at Ms from the moment a new heat makes any.
  const kept = p.msLowK[i]! < k.ms;
  if (a > 0.5 && !kept) {
    p.temperP[i] = 0;
    p.filmP[i] = 0;
  } else if (tK > M.temperMinK) {
    // Tempering needs martensite to act on: a hold before any forms (an intercritical soak, a slack quench's pearlite
    // stop) must not count against martensite made later. In the quench it waits for half of it, unless the steel
    // warms again before that: a blade lifted early.
    if (p.martensite[i]! >= M.cycleEnd && (a <= 0.5 || tK > p.msLowK[i]!)) {
      const was = p.temperP[i]!;
      const now = p.temperP[i] = temperAt(was, tK, h);
      // Austenite the quench kept breaks down once the steel is heated again, and tempers on with the martensite beside
      // it: the next dip then has nothing left to harden (round 6 F10). On the way down it is still turning to
      // martensite, and is not kept yet.
      if (a > 0 && kept && tK > p.msLowK[i]! && now > M.keptBreaksFromP) {
        const left = a * keptLeft(now) / Math.max(keptLeft(was), 1e-9);
        p.martensite[i] = p.martensite[i]! + a - left;
        // The quench already ended this cycle: what is left breaking down is no normalizing.
        a = p.austenite[i] = p.peakAustenite[i] = left;
      }
    }
    // The film needs air, so it does not grow in the quench.
    if (inAir) p.filmP[i] = temperAt(p.filmP[i]!, tK, h);
  }

  // Grain growth at high heat; it never shrinks by heat alone.
  if (tK > M.grainK) {
    const target = grainTargetAt(tK);
    const g = p.grain[i]!;
    if (g < target) p.grain[i] = g + (target - g) * (1 - Math.exp(-h / M.grainTauS));
  }

  // A transformation cycle ends: normalizing refines the grain, a hardening quench does not.
  if (a > p.peakAustenite[i]!) p.peakAustenite[i] = a;
  if (a < M.cycleEnd && p.peakAustenite[i]! >= M.cycleStart) {
    if (p.martensite[i]! < 0.5) {
      p.normalized[i] = p.normalized[i]! + 1;
      p.grain[i] = Math.max(M.grainMin, p.grain[i]! / 2);
    }
    p.peakAustenite[i] = a;
  }
}

/**
 * Advances every station's phases over one tick in which the surface went from `prevSurfaceK` to
 * `bar.surfaceK`, subdividing the tick when the surface moved fast. Writes quench cracks into `bar.crack`.
 */
export function stepPhases(p: PhaseState, bar: BarState, prevSurfaceK: Float64Array, env: PhaseEnv, dt: number): void {
  const c = bar.carbonPct;
  const k = criticalK(c);
  const carbonF = Math.pow(clamp01((c - M.crackCarbonFrom) / M.crackCarbonSpan), 1.5);
  const g = bar.geometry;
  for (let i = 0; i < bar.n; i++) {
    const t0 = prevSurfaceK[i]!;
    const t1 = bar.surfaceK[i]!;
    const steps = Math.min(M.maxSubSteps, Math.max(1, Math.ceil(Math.abs(t1 - t0) / M.subStepK)));
    const h = dt / steps;
    formed = 0;
    const inAir = env.submerged === null || env.submerged[i]! < 0.5;
    for (let s = 1; s <= steps; s++) subStep(p, i, t0 + ((t1 - t0) * s) / steps, h, c, k, inAir);
    if (formed <= 0) continue;

    const rate = Math.max(0, (t0 - t1) / dt - M.crackRateK) / M.crackRateRef;
    const grainF = 1 + M.crackGrainSlope * (p.grain[i]! - 1);
    let crack = bar.crack[i]! + formed * M.crackK * rate * carbonF * grainF;
    if (env.realDamage) crack += formed * bar.crack[i]! * M.crackGrowth * rate;
    bar.crack[i] = clamp01(crack);

    const perimeter = g.perimeter[i]!;
    const flatness = 0.25 + Math.min(2, Math.max(0, (perimeter * perimeter) / (16 * g.area[i]!) - 1)) / 2;
    p.warp[i] = clamp01(p.warp[i]! + formed * (env.flatPlunge ? 1 : M.warpEdge) * flatness);
  }
}
