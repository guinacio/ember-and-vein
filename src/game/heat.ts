/**
 * Replay fix H1 (docs/16): reading the bar's heat at the hearth without Shift. Colour names, the one-line label, the
 * hearth prompt that names the wheel's direction and the length in the fire, and what the wheel says. Pure rules.
 */
import { TEMP_K } from '../contracts/constants';
import type { Hint } from '../contracts/presentation';
import { PUMP } from './lessons';
import { NEAR_BURN_K } from './narration';

/** docs/18 U13: the bar is ready to forge from orange up (the cherry-to-orange bound of `COLOURS`), K. */
export const FORGING_HEAT_K = 1170;

/** The forge colours, coolest first, each up to (not including) its `belowK`; white-gold above the last. */
const COLOURS: readonly { belowK: number; name: string }[] = [
  { belowK: TEMP_K.faintRed, name: 'black' },
  { belowK: 980, name: 'dull red' },
  { belowK: FORGING_HEAT_K, name: 'cherry' },
  { belowK: 1370, name: 'orange' },
  { belowK: 1520, name: 'yellow' },
];

const TOO_HOT = 'too hot';

/**
 * The colour a smith calls this heat: black, dull red, cherry, orange, yellow, white-gold, and "too hot" within
 * `NEAR_BURN_K` of the burn point (a wider band than the sparks warning's `SPARKS_K`).
 */
export function heatName(tempK: number, burnK = Infinity): string {
  if (tempK > burnK - NEAR_BURN_K) return TOO_HOT;
  return COLOURS.find((c) => tempK < c.belowK)?.name ?? 'white-gold';
}

/** Kelvin to whole degrees Celsius, rounded to 10 so the label does not flicker. */
export const roundedC = (tempK: number): number => Math.round((tempK - 273.15) / 10) * 10;

/**
 * The hearth label: the colour of the hottest part, then the free end and the middle, e.g.
 * "orange · tip 1010 °C · middle 640 °C · forging heat". `strip` runs from the tongs to the free end; `freeEnd` names
 * that end. docs/18 U13: "forging heat" once the free end is at orange or above and nothing is too hot.
 */
export function heatLabel(strip: ArrayLike<number>, burnK: number, freeEnd: 'tip' | 'tang' = 'tip'): string {
  let hottest = -Infinity;
  for (let i = 0; i < strip.length; i++) hottest = Math.max(hottest, strip[i]!);
  const end = strip[strip.length - 1]!;
  const middle = strip[strip.length >> 1]!;
  const name = heatName(hottest, burnK);
  const ready = end >= FORGING_HEAT_K && name !== TOO_HOT ? ' · forging heat' : '';
  return `${name} · ${freeEnd} ${roundedC(end)} °C · middle ${roundedC(middle)} °C${ready}`;
}

/**
 * Per-station values resampled at `out.length` even steps along the bar's length (station lengths `ds`), from the
 * tongs: `fromTang` when the tongs hold the tang end (station 0), otherwise from the last station. Stations stretch
 * as the bar is drawn out, so an even strip keeps the length the coals cover where it is drawn.
 */
export function alongLength(values: ArrayLike<number>, ds: ArrayLike<number>, fromTang: boolean, out: Float32Array): Float32Array {
  const n = values.length;
  let total = 0;
  for (let i = 0; i < n; i++) total += ds[i]!;
  let station = 0, edge = ds[fromTang ? 0 : n - 1]!;
  for (let k = 0; k < out.length; k++) {
    const at = ((k + 0.5) / out.length) * total;
    while (at > edge && station < n - 1) {
      station++;
      edge += ds[fromTang ? station : n - 1 - station]!;
    }
    out[k] = values[fromTang ? station : n - 1 - station]!;
  }
  return out;
}

/** Where the hand can move the bar in the coals. */
export interface HearthHold {
  /** Bar in the coals (m). */
  inFireM: number;
  /** The wheel can push it deeper / draw it back. */
  canDeeper: boolean;
  canDrawBack: boolean;
}

const cm = (m: number) => `${Math.max(0, Math.round(m * 100))} cm`;

/**
 * What the hearth teaches with the bar in the coals. It names only the wheel directions that move the bar (wheel up
 * pushes it deeper, down draws it back: `core/stations/roam.ts`) and says how much bar is in the fire once some is out. `wantsAir`: the
 * bar will get no hotter unless somebody blows.
 */
export function hearthHints(hold: HearthHold, wantsAir = false): readonly Hint[] {
  const wheel = hold.canDeeper && hold.canDrawBack ? 'Wheel up — deeper, down — draw back'
    : hold.canDeeper ? 'Wheel up — push it deeper'
      : hold.canDrawBack ? 'Wheel down — draw it back' : null;
  return [
    PUMP,
    ...(wantsAir ? [{ words: 'The fire wants air: left mouse, in a slow rhythm', after: PUMP.teaches!.id }] : []),
    { words: 'Shift — look closer', teaches: { id: 'lookCloser', by: ['ShiftLeft', 'ShiftRight'] } },
    ...(wheel ? [{ words: wheel, teaches: { id: 'drawBack', by: ['wheel'] } }] : []),
    { words: 'E — take the bar' },
    // As far in as it goes, that is no news.
    ...(hold.canDeeper ? [{ words: `${cm(hold.inFireM)} in the fire` }] : []),
  ];
}

/** docs/18 H2: from this bite (m) the tongs hold enough bar out of the fire that sliding them down is worth saying. */
export const BITE_HINT_M = 0.01;

/**
 * What the wheel says when it turns at the hearth: the new length in the coals, or why the bar did not move.
 * `deltaM` is the draw asked for (positive draws back), `movedM` the draw it made, `maxDrawM` the furthest back it
 * goes, `biteM` how far up the bar the tongs bite: at the deepest, a bite well up the bar is why no more goes in.
 */
export function drawRemark(deltaM: number, movedM: number, inFireM: number, maxDrawM: number, biteM = 0): string | null {
  if (deltaM === 0) return null;
  const inCoals = `${cm(inFireM)} in the coals`;
  if (movedM !== 0) return movedM > 0 ? `Drawn back: ${inCoals}.` : `Pushed in: ${inCoals}.`;
  if (deltaM < 0) {
    const slide = biteM >= BITE_HINT_M ? ' To put more in, slide the tongs toward the end of the bar: hold G at the anvil.' : '';
    return `That is as deep as the tongs allow: ${inCoals}.${slide}`;
  }
  return maxDrawM > 0 ? `That is as far back as it goes: ${inCoals}.` : `Too short to draw back: ${inCoals}.`;
}
