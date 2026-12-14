/**
 * Temper colours as the smith can read them (docs/15 R4). Pure: no DOM, no three.js, no render import.
 * Colours are thin oxide films that only bare steel shows (render's `temperGate`): a face brighter than the forge
 * finish, or a fresh cut or trimmed end. The plate touches a fixed length of the bar (`plateContactM`), so the smith
 * needs to know whether that span is bright before the colours can tell them anything.
 */
import type { BilletShape } from '../contracts/billet';
import { BILLET, PLATE_CONTACT_M, SIM, TEMP_K } from '../contracts/constants';
import { FINISH, type Grip, type SurfaceState } from '../contracts/workpiece';
import { heldWindow } from './grip';
import { HARDENED_MARTENSITE01 } from './quench';

/**
 * The film's names. The lower bounds are `TEMPER_BANDS` in render, copied because the rules cannot import it;
 * tests/temper.test.ts pins the copy to it. A colour holds from its bound to the next one's.
 */
export const COLOUR_NAMES: ReadonlyArray<readonly [number, string]> = [
  [0.14, 'pale straw'],
  [0.22, 'golden straw'],
  [0.3, 'bronze'],
  [0.44, 'purple'],
  [0.56, 'blue'],
  [0.7, 'grey-blue'],
];
/** Copies of render's `TEMPER_IN.from` and `TEMPER_OUT.to`: no film below the first, none left at the second. */
export const FILM_FROM = 0.1;
export const FILM_GONE = 1.0;

/** The colour the film shows at `oxide01`, or null when there is none (still bright, or scaled right over). */
export function colourName(oxide01: number): string | null {
  if (!(oxide01 > FILM_FROM) || !(oxide01 < FILM_GONE)) return null;
  let name = COLOUR_NAMES[0]![1];
  for (const [from, n] of COLOUR_NAMES) if (oxide01 >= from) name = n;
  return name;
}

/** What the plate does to the piece, as the rule and the prompt need it. */
export interface PlateReading {
  /** Share of the stations on the plate that can show a colour, 0..1. */
  bright01: number;
  /** Mean oxide over those stations (over all of them when none is bright). */
  oxide01: number;
  plateK: number;
  /**
   * docs/18 T2: stations off the plate with a bright face (stoned, ground or cut), so a bright strip that lies past
   * the plate is told apart from a bar scaled all over. A sawn end face alone is not a strip and does not count.
   */
  brightOff: number;
  /** docs/18 Q3: the length (m) of hardened metal (martensite at least half) off the plate, which it cannot temper. */
  hardOffM: number;
}

/** A plate warmer than this over ambient is doing something to the bar. */
export const WARM_PLATE_K = 40;
/** Below this share of bright stations the working end counts as scaled over. */
export const SCALED_BELOW01 = 0.05;

const N = BILLET.stations;
const R = BILLET.radial;

/**
 * docs/18 Q3: where the plate touches the bar, in metres from the held end. A bar up to PLATE_CONTACT_M.toM long lies
 * as it always has (6-36 cm); a longer one slides back along the plate, as the oil pot slides a long bar back, so its
 * last 30 cm lie on it and the tip of a long blade can be tempered. The heat (`placementFor`), the reading and the rig
 * all take the plate from here.
 */
export function plateContactM(lengthM: number): { fromM: number; toM: number } {
  const { fromM, toM } = PLATE_CONTACT_M;
  return lengthM > toM ? { fromM: lengthM - (toM - fromM), toM: lengthM } : { fromM, toM };
}

/** The same span as fractions from the tang, mirrored with the tip in the tongs. */
export function plateWindow(grip: Readonly<Grip>, lengthM: number): { from01: number; to01: number } {
  const { fromM, toM } = plateContactM(lengthM);
  return heldWindow(grip, fromM, toM, lengthM);
}

/** A station with a face brighter than the forge finish, or a cut facet: bare metal that can show a colour. */
export function brightFace(shape: BilletShape, surface: Readonly<SurfaceState>, i: number): boolean {
  for (let s = 0; s < R; s++) {
    if ((surface.finish[i * R + s] ?? 0) > FINISH.forged || (shape.cutEdges?.[i * R + s] ?? 0) !== 0) return true;
  }
  return false;
}

/**
 * Which stations lie on the plate (their centres inside the contact span), which of them are bare metal, and how
 * many stations off the plate have a bright face.
 */
export function plateReading(
  shape: BilletShape, surface: Readonly<SurfaceState>, grip: Readonly<Grip>,
  oxide01: ArrayLike<number>, plateK: number, martensite01?: ArrayLike<number>,
): PlateReading {
  let length = 0;
  for (let i = 0; i < N; i++) length += shape.ds[i]!;
  const { from01, to01 } = plateWindow(grip, length);
  const from = from01 * length, to = to01 * length;
  let on = 0, bright = 0, brightOff = 0, hardOffM = 0, oxideAll = 0, oxideBright = 0, x = 0;
  for (let i = 0; i < N; i++) {
    const centre = x + shape.ds[i]! / 2;
    x += shape.ds[i]!;
    if (centre < from || centre > to) {
      if (brightFace(shape, surface, i)) brightOff++;
      if ((martensite01?.[i] ?? 0) >= HARDENED_MARTENSITE01) hardOffM += shape.ds[i]!;
      continue;
    }
    on++;
    oxideAll += oxide01[i] ?? 0;
    const bare = (i === N - 1 && shape.trimmed === true) || (i === 0 && shape.trimmedTang === true)
      || brightFace(shape, surface, i);
    if (bare) { bright++; oxideBright += oxide01[i] ?? 0; }
  }
  if (on === 0) return { bright01: 0, oxide01: 0, plateK, brightOff, hardOffM };
  return { bright01: bright / on, oxide01: bright > 0 ? oxideBright / bright : oxideAll / on, plateK, brightOff, hardOffM };
}

/** Less hardened metal than this (m) off the plate is not worth a word. */
export const HARD_OFF_MIN_M = 0.02;

/**
 * docs/18 Q3: hardened metal off the plate stays as hard as the quench left it. After Q3 the part off the plate is
 * always the held side, so the words say so; they do not suggest G, which puts that end in the tongs.
 */
export const HARD_OFF_PLATE_REMARK = 'Hardened metal near the tongs hangs off the plate — it will not temper there.';

/** What the plate says about hardened metal it cannot reach, or null (none worth a word, or a cold plate). */
export function hardOffRemark(reading: PlateReading): string | null {
  const warm = reading.plateK > TEMP_K.ambient + WARM_PLATE_K;
  return warm && reading.hardOffM >= HARD_OFF_MIN_M ? HARD_OFF_PLATE_REMARK : null;
}

/** True when the plate is warm and the metal on it is scaled over: no colour will show there. */
export function scaledAtPlate(reading: PlateReading): boolean {
  return reading.plateK > TEMP_K.ambient + WARM_PLATE_K && reading.bright01 < SCALED_BELOW01;
}

export const SCALED_OVER_REMARK =
  'The working end is scaled over: no colour will show. Stone or grind a strip bright first.';

/**
 * docs/18 T2: the bar has a bright strip, but none of it lies on the plate (on a bar longer than the plate, past its
 * far edge). It does not suggest G: that puts the other end in the tongs, still off the plate.
 */
export const OFF_PLATE_REMARK =
  'The bright strip lies off the plate — no colour will show there. Stone or grind a strip on the part that lies on it.';

/** What the plate says about a bar on it that can show no colour, or null when it can (or the plate is cold). */
export function plateRemark(reading: PlateReading): string | null {
  if (!scaledAtPlate(reading)) return null;
  return reading.brightOff > 0 ? OFF_PLATE_REMARK : SCALED_OVER_REMARK;
}

/** What the tail says once the film has grown past grey-blue: waiting will not bring a colour back. */
export const COLOURS_RUN = 'past blue: the colours have run';

/**
 * The tail of the plate prompt for a bright strip: its colour, the next colour and how soon it comes at the film's
 * pace (`FilmPace`, docs/18 T1), and the plate's heat, e.g. `golden straw · bronze in 3 s · plate 480 °C`.
 */
export function plateTail(reading: PlateReading, ratePerS: number | null = null): string {
  const name = colourName(reading.oxide01) ?? (reading.oxide01 >= FILM_GONE ? COLOURS_RUN : 'no colour yet');
  const next = ratePerS === null ? null : nextColour(reading.oxide01, ratePerS);
  const lead = next ? ` · ${next.name} in ${next.inS} s` : '';
  return `${name}${lead} · plate ${Math.round(reading.plateK - 273.15)} °C`;
}

/**
 * docs/18 T1: on a hot plate the colours run in seconds (straw to bronze in under 6 s at a working fire), so the prompt
 * says what comes next and when. The pace is the film's growth over at least this much sim time (s): the frame loop
 * repeats 20 Hz snapshots, so frames are no clock.
 */
export const FILM_PACE_S = 1;
/** A lead longer than this (s) is no warning worth giving. */
export const LEAD_MAX_S = 90;

/** Where each colour starts as the film grows, the last being the colours gone (`colourName`'s bands). */
const NEXT_COLOURS: ReadonlyArray<readonly [number, string]> = [
  [FILM_FROM, COLOUR_NAMES[0]![1]],
  ...COLOUR_NAMES.slice(1),
  [FILM_GONE, 'past blue'],
];

/** The next colour the film reaches and in how many whole seconds at `ratePerS`, or null when none comes soon. */
export function nextColour(oxide01: number, ratePerS: number): { name: string; inS: number } | null {
  if (!(ratePerS > 0)) return null;
  const next = NEXT_COLOURS.find(([from]) => from > oxide01);
  if (!next) return null;
  const inS = (next[0] - oxide01) / ratePerS;
  return inS <= LEAD_MAX_S ? { name: next[1], inS: Math.max(1, Math.round(inS)) } : null;
}

/** The film read at a sim tick (`SimSnapshot.tick`). */
export interface FilmSample {
  tick: number;
  oxide01: number;
}

/** The film's pace on the plate: the reading it is measured from, and its growth since the one before (per s). */
export interface FilmPace {
  from: FilmSample;
  ratePerS: number | null;
}

/**
 * One reading of the film's pace: once `FILM_PACE_S` of sim time has passed since the last measure, the growth over
 * it; until then, the pace as it was. A tick going backwards (a new bar, a load) starts again.
 */
export function stepFilmPace(pace: FilmPace | null, now: FilmSample): FilmPace {
  if (!pace || now.tick < pace.from.tick) return { from: now, ratePerS: null };
  const dtS = (now.tick - pace.from.tick) * SIM.dt;
  if (dtS < FILM_PACE_S) return pace;
  return { from: now, ratePerS: (now.oxide01 - pace.from.oxide01) / dtS };
}

/** docs/18 T1: lifted off the plate hotter than this (K, about 200 °C) the film still grows in the air. */
export const COLOURS_RUN_ABOVE_K = TEMP_K.ambient + 180;
export const LIFT_HOT_REMARK = 'The colours keep running while it is hot — dip it in the tub to stop them.';

/** What lifting the piece off the plate means: a bright strip still hot keeps colouring in the air. */
export function plateLiftRemark(reading: PlateReading, hottestK: number): string | null {
  return reading.bright01 >= SCALED_BELOW01 && hottestK > COLOURS_RUN_ABOVE_K ? LIFT_HOT_REMARK : null;
}
