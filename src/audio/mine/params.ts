/**
 * What each sound of the mine is made of (docs/02 §8, docs/03 §3), worked out from what happened in the rock. No Web Audio
 * here, so that a test can hold two sounds against each other. A voice is a handful of notes and bursts of noise.
 */
import type { RockEvent, SoundKind } from '../../contracts/rock';
import { clamp01 } from '../params';

export interface Note {
  atS: number;
  freqHz: number;
  toHz?: number;
  type?: OscillatorType;
  gain: number;
  decayS: number;
  attackS?: number;
}
export interface Noise {
  atS: number;
  filter: BiquadFilterType;
  freqHz: number;
  toHz?: number;
  q?: number;
  gain: number;
  decayS: number;
  attackS?: number;
}
export interface Voice {
  notes: Note[];
  noises: Noise[];
}
const voice = (notes: Note[], noises: Noise[] = []): Voice => ({ notes, noises });

type Heard = Extract<RockEvent, { type: 'heard' }>;
/** A light tap of the hammer. The rock says how high and how long; the family says what it is made of. */
export function tapVoice({ kind, pitchHz: f, lastsS, gain }: Pick<Heard, 'kind' | 'pitchHz' | 'lastsS' | 'gain'>): Voice {
  // The tail is heard to about a thirtieth of its height, half way down a decay to a thousandth.
  const decayS = lastsS * 2;
  const contact: Noise = { atS: 0, filter: 'bandpass', freqHz: 2600, q: 0.8, gain: 0.12 * gain, decayS: 0.012 };
  const families: Record<SoundKind, () => Voice> = {
    ring: () => voice([
      { atS: 0, freqHz: f, gain: 0.34 * gain, decayS },
      { atS: 0, freqHz: f * 2.71, gain: 0.16 * gain, decayS: decayS * 0.6 },
      { atS: 0, freqHz: f * 4.9, gain: 0.07 * gain, decayS: decayS * 0.35 },
    ], [contact]),
    knock: () => voice([
      { atS: 0, freqHz: f, toHz: f * 0.82, gain: 0.6 * gain, decayS },
      { atS: 0, freqHz: f * 1.52, gain: 0.18 * gain, decayS: decayS * 0.5 },
    ], [{ ...contact, freqHz: 900 }]),
    drum: () => voice([
      { atS: 0, freqHz: f, toHz: f * 0.9, gain: 0.62 * gain, decayS, attackS: 0.006 },
      { atS: 0, freqHz: f * 1.59, gain: 0.26 * gain, decayS: decayS * 0.7, attackS: 0.006 },
    ], [{ atS: 0, filter: 'lowpass', freqHz: 420, q: 2.5, gain: 0.3 * gain, decayS: decayS * 0.8 }]),
    rattle: () => voice([
      { atS: 0, freqHz: f, gain: 0.34 * gain, decayS: decayS * 0.6 },
    ], [0, 0.021, 0.038, 0.061, 0.079].map((atS, i) => (
      { atS, filter: 'bandpass' as const, freqHz: [1700, 3400, 2300, 3900, 1900][i]!, q: 1.8, gain: 0.75 * gain * (1 - i * 0.14), decayS: 0.018 }))),
  };
  return families[kind]();
}

/** What the struck ground is like to a tool. `hard01`: 0 peat, 0.5 limestone, 1 quartz. */
export interface Struck {
  hard01: number;
  /** Energy of the blow against a full swing. */
  power01: number;
  bounced: boolean;
  /** Mass that came off (kg). */
  chippedKg: number;
}
/** A pick or a sledge lands. A good bite is low and short, with stone in it; a bounce rings in the tool and the hands. */
export function blowVoice({ hard01, power01, bounced, chippedKg }: Struck): Voice {
  const loud = 0.25 + 0.75 * clamp01(power01);
  const soft = 1 - clamp01(hard01 * 2);
  const notes: Note[] = [{ atS: 0, freqHz: 150 - 60 * soft, toHz: 62, gain: loud * (bounced ? 0.18 : 0.55), decayS: 0.07 + 0.05 * soft }];
  const noises: Noise[] = [{ atS: 0, filter: 'lowpass', freqHz: 700 + 2600 * hard01, gain: loud * (bounced ? 0.16 : 0.42), decayS: 0.035 + 0.05 * soft }];
  if (bounced) {
    notes.push(
      { atS: 0, freqHz: 2140, gain: loud * 0.2, decayS: 0.5 }, { atS: 0, freqHz: 3380, gain: loud * 0.12, decayS: 0.32 },
      { atS: 0.085, freqHz: 2140, gain: loud * 0.05, decayS: 0.2 },
    );
  } else if (hard01 > 0.2) {
    notes.push({ atS: 0, freqHz: 900 + 700 * hard01, type: 'triangle', gain: loud * 0.1, decayS: 0.05 });
    noises.push({ atS: 0.004, filter: 'bandpass', freqHz: 1500 + 900 * hard01, q: 0.9, gain: loud * 0.3, decayS: 0.03 });
  }
  // What came off patters down.
  const falls = Math.min(5, Math.ceil(chippedKg * 2));
  for (let i = 0; i < falls; i++) {
    noises.push({ atS: 0.16 + i * 0.055 + (i % 2) * 0.021, filter: 'bandpass', freqHz: 700 + 520 * ((i * 3) % 5), q: 1.4, gain: 0.1 * (1 - i * 0.12), decayS: 0.03 });
  }
  return voice(notes, noises);
}

/** One blow on the drill: a tick at the pitch the hole gives. `dull01`: how blunt the edge is. A jammed drill only clacks. */
export function drillVoice(noteHz: number, power01: number, dull01: number, jammed: boolean, dust01: number): Voice {
  const loud = 0.3 + 0.7 * clamp01(power01);
  if (jammed) return voice([{ atS: 0, freqHz: 310, toHz: 240, gain: 0.4 * loud, decayS: 0.05 }], [{ atS: 0, filter: 'bandpass', freqHz: 850, q: 1.2, gain: 0.3 * loud, decayS: 0.02 }]);
  const keen = 1 - clamp01(dull01);
  return voice([
    { atS: 0, freqHz: noteHz, gain: loud * (0.14 + 0.26 * keen), decayS: 0.06 + 0.2 * keen },
    { atS: 0, freqHz: noteHz * 2.76, gain: loud * 0.16 * keen, decayS: 0.03 + 0.12 * keen },
    { atS: 0, freqHz: 180, toHz: 110, gain: loud * (0.2 + 0.18 * (1 - keen)), decayS: 0.045 },
  ], [{ atS: 0.006, filter: 'bandpass', freqHz: 2900 - 1700 * dust01, q: 0.8, gain: loud * 0.16, decayS: 0.05 }]);
}

/** A tap on a wedge. The note is the load's; the tighter the wedge, the longer it sings and the drier the blow. */
export function wedgeVoice(noteHz: number, load01: number, stuck: boolean): Voice {
  const tight = clamp01(load01);
  if (stuck) return voice([{ atS: 0, freqHz: 420, toHz: 360, gain: 0.35, decayS: 0.06 }], [{ atS: 0, filter: 'bandpass', freqHz: 1100, q: 1, gain: 0.25, decayS: 0.03 }]);
  const notes: Note[] = [
    { atS: 0, freqHz: noteHz, gain: 0.3, decayS: 0.12 + 0.5 * tight },
    { atS: 0, freqHz: noteHz * 2.4, gain: 0.1 + 0.08 * tight, decayS: 0.06 + 0.3 * tight },
    { atS: 0, freqHz: 170, toHz: 120, gain: 0.3 * (1 - 0.6 * tight), decayS: 0.05 },
  ];
  // Near the end the rock itself begins to tick after the blow.
  const ticks = tight > 0.7 ? [0.13, 0.29, 0.52].slice(0, Math.ceil((tight - 0.7) * 10)) : [];
  return voice(notes, ticks.map((atS) => ({ atS, filter: 'bandpass' as const, freqHz: 3300, q: 3, gain: 0.12, decayS: 0.008 })));
}

/** The rock parts: a crack that runs along the line, and lower as it goes. */
export function splitVoice(clean: boolean): Voice {
  const steps = clean ? 5 : 9;
  return voice(
    [{ atS: 0, freqHz: 210, toHz: 48, gain: 0.7, decayS: 0.35 }],
    Array.from({ length: steps }, (_, i) => ({
      atS: i * (clean ? 0.016 : 0.034) + (i % 2) * 0.006, filter: 'bandpass' as const, freqHz: 3600 - i * (clean ? 480 : 260), q: 0.7, gain: 0.55 * (1 - i / (steps + 2)), decayS: 0.03 + 0.012 * i,
    })),
  );
}

/** A block grinds as it leaves its bed. */
export const freedVoice = (massKg: number): Voice => voice([], [
  { atS: 0, filter: 'lowpass', freqHz: 520, toHz: 190, q: 1.5, gain: Math.min(0.5, 0.12 + massKg / 260), decayS: 0.4, attackS: 0.05 },
  { atS: 0.02, filter: 'bandpass', freqHz: 1700, toHz: 800, q: 0.8, gain: 0.12, decayS: 0.25, attackS: 0.03 },
]);

/** It lands: heavier is lower, longer and louder, and grit follows. */
export function landedVoice(massKg: number, speedMps: number): Voice {
  const hit = clamp01((Math.sqrt(massKg) * speedMps) / 32);
  const low = 130 / (1 + massKg / 90);
  const grit = Math.round(2 + 5 * hit);
  return voice([
    { atS: 0, freqHz: low + 40, toHz: Math.max(28, low * 0.6), gain: 0.2 + 0.75 * hit, decayS: 0.12 + Math.min(0.4, massKg / 500) },
  ], [
    { atS: 0, filter: 'lowpass', freqHz: 480, gain: 0.15 + 0.5 * hit, decayS: 0.09 + 0.12 * hit },
    ...Array.from({ length: grit }, (_, i) => ({ atS: 0.09 + i * 0.07 + (i % 3) * 0.02, filter: 'bandpass' as const, freqHz: 1300 + 600 * (i % 4), q: 1.2, gain: 0.09 * (1 - i / (grit + 1)), decayS: 0.03 })),
  ]);
}

/** The roof (docs/02 §8.2): grit, then ticks, then a groan, then the tearing crack that leaves a second and a half. */
export function roofVoice(level: 1 | 2 | 3): Voice {
  if (level === 1) {
    return voice([], Array.from({ length: 9 }, (_, i) => ({ atS: i * 0.075 + (i % 3) * 0.03, filter: 'bandpass' as const, freqHz: 2400 + 700 * (i % 4), q: 2, gain: 0.13 * (1 - i / 14), decayS: 0.022 })));
  }
  if (level === 2) {
    return voice([
      { atS: 0.35, freqHz: 92, toHz: 61, type: 'sawtooth', gain: 0.17, decayS: 1.1, attackS: 0.25 },
      { atS: 0.4, freqHz: 139, toHz: 97, gain: 0.2, decayS: 0.9, attackS: 0.2 },
    ], [0, 0.13, 0.21, 0.62, 0.95].map((atS) => ({ atS, filter: 'bandpass' as const, freqHz: 2900, q: 4, gain: 0.4, decayS: 0.012 })));
  }
  return voice([
    { atS: 0, freqHz: 260, toHz: 40, gain: 0.95, decayS: 0.6 },
  ], [
    { atS: 0, filter: 'highpass', freqHz: 1800, gain: 0.8, decayS: 0.05 },
    { atS: 0.03, filter: 'bandpass', freqHz: 2600, toHz: 380, q: 0.6, gain: 0.7, decayS: 0.9, attackS: 0.02 },
  ]);
}

/** Tons of it come down. */
export const fallVoice = (massKg: number): Voice => {
  const big = clamp01(massKg / 1500);
  return voice([
    { atS: 0, freqHz: 74, toHz: 26, gain: 1, decayS: 1.2 + big }, { atS: 0.14, freqHz: 58, toHz: 24, gain: 0.8, decayS: 1.1 },
  ], [
    { atS: 0, filter: 'lowpass', freqHz: 900, toHz: 160, gain: 0.95, decayS: 1.4 + big },
    ...Array.from({ length: 9 }, (_, i) => ({ atS: 0.12 + i * 0.16 + (i % 2) * 0.05, filter: 'bandpass' as const, freqHz: 420 + 230 * ((i * 2) % 5), q: 0.9, gain: 0.34 * (1 - i / 11), decayS: 0.09 })),
  ]);
};

/** Larch talks: a dry creak that rises with its load. */
export const creakVoice = (load01: number): Voice => voice(
  Array.from({ length: 6 }, (_, i) => ({ atS: i * (0.075 - 0.03 * clamp01(load01)), freqHz: 240 + 190 * clamp01(load01) + i * 17, type: 'sawtooth' as const, gain: 0.11 + 0.1 * clamp01(load01), decayS: 0.04 })),
  [{ atS: 0, filter: 'bandpass', freqHz: 1200, q: 5, gain: 0.1, decayS: 0.35, attackS: 0.05 }],
);
export const propBreaksVoice = (): Voice => voice(
  [{ atS: 0, freqHz: 330, toHz: 90, type: 'triangle', gain: 0.6, decayS: 0.14 }],
  [0, 0.018, 0.05].map((atS, i) => ({ atS, filter: 'bandpass' as const, freqHz: 2300 - 500 * i, q: 0.8, gain: 0.7 - 0.18 * i, decayS: 0.05 })),
);

/** The bar works in its crack: a squeal of iron and a grind that deepens as the block moves. */
export const pryVoice = (moved01: number): Voice => voice(
  [{ atS: 0, freqHz: 610 - 260 * clamp01(moved01), type: 'triangle', gain: 0.06, decayS: 0.12, attackS: 0.02 }],
  [{ atS: 0, filter: 'bandpass', freqHz: 900 - 560 * clamp01(moved01), q: 1.6, gain: 0.12 + 0.2 * clamp01(moved01), decayS: 0.16, attackS: 0.03 }],
);

/** The tool goes through the air and meets nothing. */
export const missVoice = (power01: number): Voice => voice([], [{ atS: 0, filter: 'bandpass', freqHz: 420, toHz: 900, q: 1.2, gain: 0.1 + 0.12 * power01, decayS: 0.16, attackS: 0.05 }]);
/** Setting a thing of this mass on rock. */
export const setDownVoice = (massKg: number): Voice => landedVoice(Math.max(1, massKg), 1.2);
export const stepVoice = (soft: boolean): Voice => voice(
  [{ atS: 0, freqHz: soft ? 70 : 105, toHz: 50, gain: 0.1, decayS: 0.05 }],
  [{ atS: 0, filter: 'bandpass', freqHz: soft ? 420 : 1500, q: 0.7, gain: soft ? 0.09 : 0.06, decayS: soft ? 0.07 : 0.035 }, { atS: 0.045, filter: 'bandpass', freqHz: soft ? 300 : 2300, q: 1, gain: 0.035, decayS: 0.03 }],
);
export const dripVoice = (high01: number): Voice => voice([{ atS: 0, freqHz: 900 + 900 * high01, toHz: 1500 + 1200 * high01, gain: 0.07, decayS: 0.09, attackS: 0.004 }]);

/** The mine's echo by the size of the space round the player (m across): how long it is, and how much of it there is. */
export function echoFor(acrossM: number): { wet: number; cutoffHz: number } {
  const big = clamp01((acrossM - 1) / 7);
  return { wet: 0.12 + 0.3 * big, cutoffHz: 3200 - 1700 * big };
}

/**
 * What a listener tells voices apart by: the pitch heard first (Hz), how long it lasts, whether there is grit in it, and
 * whether a hollow booms on under it.
 */
export function character({ notes, noises }: Voice): { pitchHz: number; lastsS: number; grit: boolean; hollow: boolean } {
  const lead = notes.reduce<Note | null>((a, b) => (!a || b.gain > a.gain ? b : a), null);
  return {
    pitchHz: lead?.freqHz ?? 0,
    lastsS: Math.max(0, ...notes.map((n) => n.atS + n.decayS), ...noises.map((n) => n.atS + n.decayS)),
    grit: noises.filter((n) => n.freqHz >= 1500 && n.freqHz <= 4000 && n.atS > 0.01).length >= 3,
    hollow: noises.some((n) => n.freqHz < 500 && n.decayS > 0.3),
  };
}
