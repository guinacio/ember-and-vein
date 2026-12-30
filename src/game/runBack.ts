/**
 * Tempering by eye, as the ruin has it (docs/05 §1): a tool is hardened at its end alone and taken out of the water. The heat
 * left behind that end runs back into it and draws the brittleness, one colour after another, until water stops it. The heat
 * core does all of that by itself. Here is what shows of it, and what is said. Pure.
 */
import { BILLET } from '../contracts/constants';
import { FINISH } from '../contracts/workpiece';
import { colourName, COLOUR_NAMES, colourWords, FILM_FROM } from './temper';
import { HARD_FROM01 } from './tempering';
import { LIVE_AUSTENITE01, type StationSpan } from './quench';

/** A film a tool can be stopped at. */
export type TemperColour = 'golden straw' | 'bronze' | 'purple' | 'blue';

/** What lies this near behind the end can still warm it (m). */
export const REACH_M = 0.12;
/** Heat behind the end that brings up a colour in less than a minute (K), and how much hotter than the end that is. */
const RUNS_FROM_K = 600, HOTTER_K = 50;
/** As hard as this (HRC) there is something to draw. */
const HARD_HRC = 50;

/** The bar's stations, tang end first, and which of them is the outermost of the end that works. */
export interface BackStations {
  surfaceK: ArrayLike<number>;
  austenite: ArrayLike<number>;
  martensite: ArrayLike<number>;
  hardnessHRC: ArrayLike<number>;
  oxide01: ArrayLike<number>;
}

export interface EndReading {
  /** The film on it: 0 bright. */
  oxide01: number;
  /** A file skates off it. */
  hard: boolean;
  /** Heat still runs into it. */
  running: boolean;
  /** Something behind it would still harden in the water. */
  glows: boolean;
}

/** What the hardened end shows; null while there is nothing hard at the end. `near`: the stations within `REACH_M` of it. */
export function endReading(s: BackStations, end: number, near: StationSpan): EndReading | null {
  if (!(s.martensite[end]! > HARD_FROM01) || s.austenite[end]! >= LIVE_AUSTENITE01) return null;
  let behindK = 0, glows = false;
  for (let i = 0; i < s.surfaceK.length; i++) {
    if (s.austenite[i]! >= LIVE_AUSTENITE01) glows = true;
    if (i >= near.first && i <= near.last) behindK = Math.max(behindK, s.surfaceK[i]!);
  }
  return {
    oxide01: s.oxide01[end]!, hard: s.hardnessHRC[end]! >= HARD_HRC, glows,
    running: behindK > RUNS_FROM_K && behindK > s.surfaceK[end]! + HOTTER_K,
  };
}

/** The faces of the stations `on` rubbed bright with a stone: only bare iron shows a colour. */
export function rubbed(finish: Uint8Array, on: StationSpan): Uint8Array {
  const next = finish.slice(), from = on.first * BILLET.radial, to = (on.last + 1) * BILLET.radial;
  for (let k = from; k < to; k++) next[k] = Math.max(next[k]!, FINISH.filed);
  return next;
}

const order = (name: string) => COLOUR_NAMES.findIndex(([, one]) => one === name);
const cap = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** For the prompt, while the heat runs. */
export const endWords = ({ oxide01 }: EndReading): string => `its end: ${colourWords(oxide01)}`;
/** Out of the water with a hard end and the rest still hot. */
export const runsBackRemark = ({ hard }: EndReading, to: TemperColour): string =>
  `${hard ? 'Its end is hard. Rubbed bright, it' : 'Rubbed bright, its end'} will show the heat behind running back into it: when ${to} comes, back into the water.`;
/** Out of the water again, after it was stopped once. */
export const STILL_RUNS_REMARK = 'The heat behind it still runs into its end.';
/** The film has come to the colour that is wanted. */
export const reached = ({ oxide01 }: EndReading, to: TemperColour): boolean => oxide01 >= COLOUR_NAMES[order(to)]![0];
/** Called as it comes, or when the smith first sees it again. Past them all, as in the fire on its way to be forged, it is not called. */
export function reachedRemark({ oxide01 }: EndReading, to: TemperColour): string | null {
  const name = colourName(oxide01);
  if (!name) return null;
  return name === to ? `${cap(to)}. Into the water with it.` : `${cap(name)} already, past ${to}. Into the water with it.`;
}

/** What becomes of the rest, when an end is stopped: it went in too, it goes in by itself later (the tub), or it stays out (the oil). */
export type TheRest = 'in' | 'follows' | 'stays';
const STILL_GLOWS: Readonly<Record<TheRest, string>> = {
  in: ' What still glowed behind it is hard now too.',
  follows: ' Leave it there and look about you: once the glow behind it is out, the rest goes in by itself.',
  stays: ' Leave it there until the glow behind it is out.',
};

/** Back in the water: what the end came to. */
export function stoppedRemark({ oxide01, glows, hard }: EndReading, to: TemperColour, rest: TheRest): string {
  const name = colourName(oxide01), is = name ? order(name) - order(to) : 0;
  const after = glows ? STILL_GLOWS[rest] : '';
  if (!name) {
    return oxide01 > FILM_FROM ? `The colours had run past blue: its end has gone soft. It can be hardened again.${after}`
      : `Stopped before any colour came: its end is as ${hard ? 'brittle as ' : ''}it was.${after}`;
  }
  if (!hard && is <= 0) return `Stopped at ${name}: tough, though a file still bites it.${after}`;
  return `Stopped at ${name}: ${is < 0 ? 'very hard, and still a little brittle' : is > 0 ? 'tough, but it will blunt sooner' : 'hard, and no longer brittle'}.${after}`;
}
/** The end alone was under water. What was over it has lost its glow, and hardens no more. */
export const REST_GOES_IN_REMARK = 'The glow behind it is out, and all of it goes in to cool.';
