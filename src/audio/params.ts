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

/** The shortest a cracked bar's ring gets, as a share of a sound bar's: a bar all but through still rings a little. */
export const DEAD_RING_FLOOR = 0.05;

/**
 * Strike v2 phase C (docs/17 §4.6): a cracked bar rings dead. The ring's decay scales with `1 − crack`, so a bar
 * with no crack rings as it always did (exactly 1) and one all but through only clacks.
 */
export function ringDecayScale(crack01: number): number {
  return Math.max(DEAD_RING_FLOOR, 1 - clamp01(crack01));
}

/** `crack01` is the crack at the struck station; absent is a sound bar. */
export function strikeVoice(tempK: number, energy01: number, cold: boolean, crack01 = 0): StrikeVoice {
  const temp = Number.isFinite(tempK) ? tempK : TEMP_K.ambient;
  const softness = smoothstep(TEMP_K.faintRed, TEMP_K.orange, temp);
  const loudness = lerp(0.2, 1, clamp01(energy01));
  const f0 = COLD_F0_HZ * (1 - HOT_PITCH_DROP * softness);
  const decayS = COLD_DECAY_S * (HOT_DECAY_S / COLD_DECAY_S) ** softness * ringDecayScale(crack01);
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

/* ---------------------------------------------------------------- offcut -- */

/** What breaks off the bar: the sharp crack of the part. `tempK` softens it (hot steel tears, cold steel snaps). */
export interface SnapVoice {
  /** The bright crack of the fracture. */
  crack: { freqHz: number; q: number; gain: number; decayS: number };
  /** The body of the bar letting go. */
  body: { fromHz: number; toHz: number; gain: number; decayS: number };
  /** A short ping of the freed end, higher for a short piece. */
  ping: { freqHz: number; gain: number; decayS: number };
}

/** Pitch of a bar piece's ring: shorter pieces ring higher. */
export function offcutRingHz(lengthM: number): number {
  const len = Number.isFinite(lengthM) ? Math.min(0.5, Math.max(0.01, lengthM)) : 0.1;
  return Math.min(4200, Math.max(900, 1500 * Math.sqrt(0.1 / len)));
}

export function snapVoice(tempK: number, lengthM: number): SnapVoice {
  const temp = Number.isFinite(tempK) ? tempK : TEMP_K.ambient;
  const softness = smoothstep(TEMP_K.faintRed, TEMP_K.orange, temp);
  return {
    crack: { freqHz: lerp(3800, 1500, softness), q: 0.9, gain: lerp(0.5, 0.32, softness), decayS: lerp(0.018, 0.04, softness) },
    body: { fromHz: lerp(260, 170, softness), toHz: 70, gain: lerp(0.3, 0.45, softness), decayS: 0.09 },
    ping: { freqHz: offcutRingHz(lengthM), gain: lerp(0.12, 0.03, softness), decayS: lerp(0.35, 0.08, softness) },
  };
}

/** Longest the clatter's taps trail after the first landing (s). */
export const CLATTER_SPAN_S = 0.55;

export interface ClatterTap {
  /** Seconds after the first landing. */
  atS: number;
  gain: number;
  /** Ring pitch of this tap (Hz): the piece's ring, jittered so no two taps are the same. */
  freqHz: number;
}

/**
 * The offcut hitting the floor: a hard first tap and two or three smaller ones with shrinking gaps, as a bar piece
 * bounces to rest. `random` jitters the gaps and pitches.
 */
export function clatterTaps(lengthM: number, random: () => number): ClatterTap[] {
  const base = offcutRingHz(lengthM);
  const count = 3 + (random() < 0.5 ? 1 : 0);
  const taps: ClatterTap[] = [];
  let atS = 0;
  let gap = 0.17 + random() * 0.05;
  for (let i = 0; i < count; i++) {
    taps.push({ atS, gain: 0.6 * 0.45 ** i, freqHz: base * (1 + (random() - 0.5) * 0.18) });
    atS += gap;
    gap *= 0.55 + random() * 0.1;
  }
  return taps;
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

/* ----------------------------------------------------------------- bench -- */

/** Most skitter or tick one-shots a second; keeps a per-frame caller cheap. */
export const BENCH_MAX_SHOTS_PER_S = 6;
const SKATE_HARDNESS_HRC = 45;

export interface BenchLevels {
  /** Band-passed white noise: saw and file rasp, stone and strop hiss, grindstone grit. */
  hiss: { gain: number; hz: number; q: number; amHz: number; amDepth: number };
  /** Brown-noise wheel rumble. */
  rumble: { gain: number; hz: number; amHz: number; amDepth: number };
  /** Narrow wooden creak of the brace. */
  creak: { gain: number; hz: number; amHz: number; amDepth: number };
  /** Thin skitter one-shots while a tool skates; null when it is not skating. */
  skitter: { kind: 'squeal' | 'ring'; perS: number; gain: number; hz: number } | null;
  /** Crisp curl-cutting ticks of the drill. */
  tick: { perS: number; gain: number };
}

const NO_LAYER = { gain: 0, hz: 1000, q: 1, amHz: 1, amDepth: 0 };

export function benchLevels(
  state: { tool: string; speed01: number; bite01: number; hardnessHRC: number; wet: boolean } | null,
): BenchLevels {
  const silent: BenchLevels = {
    hiss: NO_LAYER,
    rumble: { gain: 0, hz: 120, amHz: 4, amDepth: 0 },
    creak: { gain: 0, hz: 280, amHz: 2, amDepth: 0 },
    skitter: null,
    tick: { perS: 0, gain: 0 },
  };
  if (!state) return silent;
  const speed = clamp01(state.speed01);
  const bite = clamp01(state.bite01);
  const hrc = Number.isFinite(state.hardnessHRC) ? state.hardnessHRC : 0;
  if (!(speed > 0)) return silent;
  // 1 when the tool is skating on the steel, 0 once it bites.
  const skate = 1 - smoothstep(0.02, 0.15, bite);

  switch (state.tool) {
    case 'saw': {
      const level = lerp(0.35, 1, bite) * (1 - 0.85 * skate);
      return {
        ...silent,
        hiss: { gain: 0.16 * speed * level, hz: lerp(2400, 4200, speed), q: 1.1, amHz: lerp(14, 40, speed), amDepth: 0.65 },
        skitter:
          skate > 0.5
            ? { kind: 'squeal', perS: BENCH_MAX_SHOTS_PER_S * speed, gain: 0.035 * speed, hz: 5200 }
            : null,
      };
    }
    case 'file': {
      const rings = skate > 0.5 && hrc > SKATE_HARDNESS_HRC;
      const level = lerp(0.4, 1, bite) * (1 - 0.8 * skate);
      return {
        ...silent,
        hiss: { gain: 0.15 * speed * level, hz: lerp(1100, 2200, speed), q: 0.9, amHz: lerp(10, 28, speed), amDepth: 0.8 },
        skitter: rings ? { kind: 'ring', perS: BENCH_MAX_SHOTS_PER_S * speed, gain: 0.04 * speed, hz: 3200 } : null,
      };
    }
    case 'stone':
      return { ...silent, hiss: { gain: 0.07 * speed, hz: 4400, q: 1.4, amHz: 1, amDepth: 0 } };
    case 'strop':
      return { ...silent, hiss: { gain: 0.06 * speed, hz: 700, q: 0.4, amHz: 1, amDepth: 0 } };
    case 'drill':
      return {
        ...silent,
        creak: { gain: 0.09 * speed, hz: lerp(240, 340, speed), amHz: lerp(1.5, 5, speed), amDepth: 0.85 },
        tick: { perS: BENCH_MAX_SHOTS_PER_S * bite * speed, gain: lerp(0.03, 0.09, bite) },
      };
    case 'grind': {
      const wet = state.wet;
      return {
        ...silent,
        rumble: {
          gain: 0.22 * speed,
          hz: lerp(80, 200, speed) * (wet ? 0.8 : 1),
          amHz: lerp(4, 18, speed),
          amDepth: 0.25,
        },
        hiss: {
          gain: 0.16 * bite * speed * (wet ? 0.7 : 1),
          hz: wet ? 1700 : 4600,
          q: wet ? 0.5 : 0.9,
          amHz: 1,
          amDepth: 0,
        },
      };
    }
    default:
      return silent;
  }
}
