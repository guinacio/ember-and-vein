/** Pure game-state to sound-parameter mappings. No Web Audio here, so node can test it. */
import { TEMP_K } from '../contracts/constants';

export function clamp01(x: number): number {
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = clamp01((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

/* ---------------------------------------------------------------- strike -- */

/** Ring modes as multiples of the fundamental (doc 02 §6.1). */
export const MODE_RATIOS = [1, 2.76, 5.4, 8.93] as const;

const MODE_GAINS = [0.3, 0.2, 0.14, 0.09] as const;
const MODE_DECAY_SCALE = [1, 0.72, 0.5, 0.34] as const;
/** Share of each mode lost at full forging heat: the high modes die first. */
const MODE_HOT_LOSS = [0.35, 0.75, 0.92, 0.97] as const;
const COLD_F0_HZ = 540;
const COLD_DECAY_S = 1.4;
const HOT_DECAY_S = 0.09;
const HOT_PITCH_DROP = 0.18;

export interface ModeVoice {
  freqHz: number;
  gain: number;
  decayS: number;
}

export interface StrikeVoice {
  /** 0 = cold bell-like steel, 1 = forging heat. */
  softness: number;
  loudness: number;
  modes: readonly ModeVoice[];
  /** Hammer contact transient (filtered noise). */
  contact: { freqHz: number; gain: number; decayS: number };
  /** The dull body of a blow into soft steel. */
  thud: { fromHz: number; toHz: number; cutoffHz: number; gain: number; decayS: number };
  /** Flat, unringing clink warning that the steel is too cold to work. */
  clink: { freqsHz: readonly [number, number]; gain: number; decayS: number } | null;
}

export function strikeVoice(tempK: number, energy01: number, cold: boolean): StrikeVoice {
  const temp = Number.isFinite(tempK) ? tempK : TEMP_K.ambient;
  const softness = smoothstep(TEMP_K.faintRed, TEMP_K.orange, temp);
  const loudness = lerp(0.2, 1, clamp01(energy01));
  const f0 = COLD_F0_HZ * (1 - HOT_PITCH_DROP * softness);
  const decayS = COLD_DECAY_S * (HOT_DECAY_S / COLD_DECAY_S) ** softness;
  return {
    softness,
    loudness,
    modes: MODE_RATIOS.map((ratio, i) => ({
      freqHz: f0 * ratio,
      gain: loudness * MODE_GAINS[i]! * (1 - MODE_HOT_LOSS[i]! * softness),
      decayS: decayS * MODE_DECAY_SCALE[i]!,
    })),
    contact: {
      freqHz: lerp(4200, 900, softness),
      gain: loudness * lerp(0.35, 0.2, softness),
      decayS: lerp(0.008, 0.02, softness),
    },
    thud: {
      fromHz: 190,
      toHz: 85,
      cutoffHz: lerp(1400, 650, softness),
      gain: loudness * lerp(0.08, 0.65, softness),
      decayS: lerp(0.05, 0.11, softness),
    },
    clink: cold ? { freqsHz: [2090, 2230], gain: loudness * 0.16, decayS: 0.07 } : null,
  };
}

/* ----------------------------------------------------------------- flint -- */

export interface Scrape {
  atS: number;
  durationS: number;
  fromHz: number;
  toHz: number;
}

/** Two or three scrapes, one after another. */
export function flintScrapes(random: () => number): Scrape[] {
  const count = random() < 0.5 ? 2 : 3;
  const scrapes: Scrape[] = [];
  let atS = 0;
  for (let i = 0; i < count; i++) {
    const durationS = 0.05 + random() * 0.04;
    const fromHz = 3600 + random() * 1200;
    scrapes.push({ atS, durationS, fromHz, toHz: fromHz * (1.5 + random() * 0.3) });
    atS += durationS + 0.08 + random() * 0.08;
  }
  return scrapes;
}

/* ---------------------------------------------------------------- hearth -- */

export function hearthLevels(fire01: number, airflow01: number) {
  const fire = clamp01(fire01);
  const air = clamp01(airflow01);
  return {
    rumbleGain: fire * lerp(0.7, 1, air) * 0.34,
    roarGain: fire * fire * lerp(0.4, 1, air) * 0.16,
    hissGain: air ** 1.2 * 0.3,
    hissHz: lerp(900, 2400, air),
    cracklesPerS: fire > 0.01 ? fire * lerp(3, 12, fire) * lerp(1, 1.8, air) : 0,
    crackleGain: fire > 0.01 ? lerp(0.06, 0.2, fire) : 0,
  };
}

/* ---------------------------------------------------------------- quench -- */

export function quenchLevels(boil01: number) {
  const boil = clamp01(boil01);
  const active = boil > 0.01;
  return {
    /** High vapour-jacket hiss, strongest while the steel is hottest. */
    hissGain: boil ** 1.5 * 0.26,
    seetheGain: boil * 0.2,
    bubblesPerS: active ? lerp(3, 32, boil) : 0,
    bubbleHz: lerp(260, 520, boil),
    bubbleGain: active ? lerp(0.03, 0.1, boil) : 0,
  };
}

/* ------------------------------------------------------------------ flare -- */

/** Oil flaring round red-hot steel: duller, lower and more sluggish than the water quench. */
export function flareLevels(flare01: number) {
  const flare = clamp01(flare01);
  const active = flare > 0.01;
  return {
    /** Rolling low roar of burning vapour. */
    roarGain: flare ** 1.2 * 0.3,
    roarHz: lerp(140, 420, flare),
    /** Soft, oily sizzle, well below the water hiss. */
    sizzleGain: flare * 0.1,
    sizzleHz: lerp(1000, 1800, flare),
    bubblesPerS: active ? lerp(2, 14, flare) : 0,
    bubbleHz: lerp(90, 190, flare),
    bubbleGain: active ? lerp(0.03, 0.09, flare) : 0,
    cracklesPerS: active ? lerp(1.5, 9, flare) : 0,
    crackleHz: lerp(1400, 2600, flare),
    crackleGain: active ? lerp(0.03, 0.1, flare) : 0,
  };
}

/** The soft "whumpf" of the oil catching, played once as a flare begins. */
export const FLARE_WHUMP = { fromHz: 85, toHz: 38, gain: 0.55, decayS: 0.32, cutoffHz: 420, noiseGain: 0.4, noiseDecayS: 0.22 } as const;

/** Flare level that starts a whumpf, and the level it must fall below before it can start another. */
export const FLARE_IGNITE = 0.12;
export const FLARE_REARM = 0.03;

/* ---------------------------------------------------------------- magnet -- */

export const MAGNET_MIN_GAP_S = 0.12;

export interface MagnetVoice {
  /** Bright metallic tick. */
  tick: { freqHz: number; gain: number; decayS: number };
  /** Short body of the clack. */
  clack: { freqHz: number; gain: number; decayS: number };
  /** Tiny ring of the small magnet. */
  ring: { freqsHz: readonly [number, number]; gain: number; decayS: number };
}

/** A 3-5 cm magnet meeting a bar; `random` varies the pitch a little. */
export function magnetVoice(random: () => number): MagnetVoice {
  const detune = 1 + (random() - 0.5) * 0.16;
  return {
    tick: { freqHz: 5200 * detune, gain: 0.3, decayS: 0.008 },
    clack: { freqHz: 780 * detune, gain: 0.2, decayS: 0.035 },
    ring: { freqsHz: [2350 * detune, 2350 * detune * 2.76], gain: 0.07, decayS: 0.22 },
  };
}

/* ----------------------------------------------------------------- grains -- */

/**
 * Random (Poisson) arrivals at a given rate. Returns at most one arrival per poll, and none while
 * the clock stands still, so a per-frame caller can never burst.
 */
export function createPoissonClock(random: () => number) {
  let nextAt: number | null = null;
  return (nowS: number, ratePerS: number): boolean => {
    if (!(ratePerS > 0)) {
      nextAt = null;
      return false;
    }
    const gap = () => Math.min(3, Math.max(0.015, -Math.log(1 - random()) / ratePerS));
    // First poll, or the rate has risen so far that the old wait is stale.
    if (nextAt === null || nextAt - nowS > 4 / ratePerS) {
      nextAt = nowS + gap();
      return false;
    }
    if (nowS < nextAt) return false;
    nextAt = nowS + gap();
    return true;
  };
}
