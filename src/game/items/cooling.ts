/** A piece put down goes on cooling by the day's clock, though no simulation runs for it (docs/07 §4). */
import { TEMP_K } from '../../contracts/constants';
import type { PieceAtRest } from '../../contracts/item';

/** Hours of the day for a bar's heat above the room to fall to 1/e of itself: about ten minutes in still air. */
const COOLS_IN_H = 1 / 6;
/** Hotter than this (K), a bar is for the tongs. */
export const HANDS_BEAR_K = 330;

/**
 * `rest` with its heat as it is at `atH`; the same object when no time has passed. Only for what a piece feels and looks
 * like lying there: its steel stays as it was put down. What it is by then is `rested()` in `core/areas/resting.ts`, where
 * the heat core turns the structure too. Never keep, read or restore a piece from this.
 */
export function cooled(rest: PieceAtRest, atH: number): PieceAtRest {
  const hours = atH - rest.atH;
  if (!(hours > 0)) return rest;
  const left = Math.exp(-hours / COOLS_IN_H);
  const cool = (k: number) => TEMP_K.ambient + (k - TEMP_K.ambient) * left;
  return { ...rest, atH, bar: { ...rest.bar, surfaceK: rest.bar.surfaceK.map(cool), coreK: rest.bar.coreK.map(cool) } };
}

export const hottestK = (rest: PieceAtRest): number => rest.bar.surfaceK.reduce((a, b) => Math.max(a, b), 0);
