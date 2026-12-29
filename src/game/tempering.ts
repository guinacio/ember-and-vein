/**
 * What tempering a hardened piece has had, read from the heats of its stations (docs/06 §4.1). Pure.
 *
 * A temper is hard steel warmed again. So each station is held against the lowest heat it has been at since it hardened
 * (`SteelPhases.msLowK`): steel still on its way down from the quench, at the waterline or beside a glowing tong end, is
 * not being tempered, and heat that runs back from the body into a hard edge is. What counts is the end that works.
 */
import { LIVE_AUSTENITE01, stationSpan, type StationSpan } from './quench';

/** Steel is hard from this share of martensite. */
export const HARD_FROM01 = 0.2;
/** Warmed again: this far over the lowest it has been (K). */
const WARMED_K = 25;
/** The working end: this much of the end away from the tongs (m). */
const WORKING_END_M = 0.03;

export interface HardStations {
  surfaceK: ArrayLike<number>;
  martensite: ArrayLike<number>;
  msLowK: ArrayLike<number>;
}

/** Follows the highest heat each hard station has come back to, in `highK`; 0 where it has not, or is not hard. */
export function followTemper(highK: Float32Array, now: HardStations): void {
  for (let i = 0; i < highK.length; i++) {
    if (!(now.martensite[i]! > HARD_FROM01)) highK[i] = 0;
    else if (now.surfaceK[i]! >= now.msLowK[i]! + WARMED_K) highK[i] = Math.max(highK[i]!, now.surfaceK[i]!);
  }
}

/** The stations that work: the end away from the tongs, `free`. `ds` is each station's length. */
export function workingEnd(ds: ArrayLike<number>, free: 'tang' | 'tip'): StationSpan {
  const part = WORKING_END_M / Array.from(ds).reduce((a, b) => a + b, 0);
  return free === 'tip' ? stationSpan(ds, 1 - part, 1) : stationSpan(ds, 0, part);
}

/** The heat the working end `end` was tempered at (K): the middle one of its hard stations, of all when none is hard there; 0 if not warmed. */
export function temperedAtK(highK: Float32Array, martensite: ArrayLike<number>, end: StationSpan): number {
  const hard = Array.from(highK.keys()).filter((i) => martensite[i]! > HARD_FROM01);
  const working = hard.filter((i) => i >= end.first && i <= end.last);
  const heats = (working.length > 0 ? working : hard).map((i) => highK[i]!).sort((a, b) => a - b);
  return heats[(heats.length - 1) >> 1] ?? 0;
}

/** The working end was heated past tempering: it holds austenite again, and what the quench gave it is gone. */
export function heatedThrough(austenite: ArrayLike<number>, { first, last }: StationSpan): boolean {
  for (let i = first; i <= last; i++) if (austenite[i]! >= LIVE_AUSTENITE01) return true;
  return false;
}
