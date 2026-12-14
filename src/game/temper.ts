/**
 * Temper colours as the smith can read them (docs/15 R4). Pure: no DOM, no three.js, no render import.
 * Colours are thin oxide films that only bare steel shows (render's `temperGate`): a face brighter than the forge
 * finish, or a fresh cut or trimmed end. The plate touches a fixed span of the bar, so the smith needs to know
 * whether that span is bright before the colours can tell them anything.
 */
import type { BilletShape } from '../contracts/billet';
import { BILLET, PLATE_CONTACT_M, TEMP_K } from '../contracts/constants';
import { FINISH, type Grip, type SurfaceState } from '../contracts/workpiece';
import { heldWindow } from './grip';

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
}

/** A plate warmer than this over ambient is doing something to the bar. */
export const WARM_PLATE_K = 40;
/** Below this share of bright stations the working end counts as scaled over. */
export const SCALED_BELOW01 = 0.05;

const N = BILLET.stations;
const R = BILLET.radial;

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
  oxide01: ArrayLike<number>, plateK: number,
): PlateReading {
  let length = 0;
  for (let i = 0; i < N; i++) length += shape.ds[i]!;
  const { from01, to01 } = heldWindow(grip, PLATE_CONTACT_M.fromM, PLATE_CONTACT_M.toM, length);
  const from = from01 * length, to = to01 * length;
  let on = 0, bright = 0, brightOff = 0, oxideAll = 0, oxideBright = 0, x = 0;
  for (let i = 0; i < N; i++) {
    const centre = x + shape.ds[i]! / 2;
    x += shape.ds[i]!;
    if (centre < from || centre > to) {
      if (brightFace(shape, surface, i)) brightOff++;
      continue;
    }
    on++;
    oxideAll += oxide01[i] ?? 0;
    const bare = (i === N - 1 && shape.trimmed === true) || (i === 0 && shape.trimmedTang === true)
      || brightFace(shape, surface, i);
    if (bare) { bright++; oxideBright += oxide01[i] ?? 0; }
  }
  if (on === 0) return { bright01: 0, oxide01: 0, plateK, brightOff };
  return { bright01: bright / on, oxide01: bright > 0 ? oxideBright / bright : oxideAll / on, plateK, brightOff };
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

/** The tail of the plate prompt for a bright strip: its colour and the plate's heat, e.g. `golden straw · plate 240 °C`. */
export function plateTail(reading: PlateReading): string {
  const name = colourName(reading.oxide01) ?? (reading.oxide01 >= FILM_GONE ? COLOURS_RUN : 'no colour yet');
  return `${name} · plate ${Math.round(reading.plateK - 273.15)} °C`;
}
