/**
 * Surface finish rules (M6): what a tool leaves, what heat takes back, and how the edge reads. Pure.
 * Finish is one `FinishLevel` per station and outgoing outline edge (`SurfaceState.finish`, N * R).
 */
import { BILLET } from '../contracts/constants';
import { FRESH_FACET } from '../contracts/station';
import { FINISH, type FinishLevel } from '../contracts/workpiece';

const N = BILLET.stations;
const R = BILLET.radial;

/**
 * Above this surface temperature (K) bright metal scales over. About 630 °C: well above any temper colour, so
 * tempering keeps the polish that makes the colours readable.
 */
export const SCALE_OVER_K = 900;

/** The faces a stroke made (`FRESH_FACET` in its slots) take the tool's finish; every other face keeps `finish`. */
export function withToolFinish(finish: Uint8Array, slots: Uint8Array, level: FinishLevel): Uint8Array {
  const next = finish.slice();
  for (let k = 0; k < N * R; k++) if (slots[k] === FRESH_FACET) next[k] = level;
  return next;
}

/** Bright faces on stations hotter than `SCALE_OVER_K` drop to a forge finish. Null when nothing changes. */
export function scaleOver(finish: Uint8Array, surfaceK: ArrayLike<number>): Uint8Array | null {
  let next: Uint8Array | null = null;
  for (let i = 0; i < N; i++) {
    if (!((surfaceK[i] ?? 0) > SCALE_OVER_K)) continue;
    for (let s = 0; s < R; s++) {
      const k = i * R + s;
      if (finish[k]! > FINISH.forged) (next ??= finish.slice())[k] = FINISH.forged;
    }
  }
  return next;
}

/** How many faces have each finish, for readouts. */
export function finishCounts(finish: Uint8Array): Record<keyof typeof FINISH, number> {
  const counts = { scale: 0, forged: 0, filed: 0, ground: 0, polished: 0 };
  const names = Object.keys(FINISH) as (keyof typeof FINISH)[];
  for (const level of finish) counts[names[level]!]++;
  return counts;
}

export type EdgeGrade = 'blunt' | 'coarse' | 'fine' | 'keen';

/**
 * How an edge reads to a smith's thumb: by its width just behind the apex (`forge/bench.ts` `edgeWidth`), and by
 * the finish of the faces that meet there. Only polished faces make a fine or keen edge.
 */
export function edgeGrade(widthM: number, apexFinish: number): EdgeGrade {
  if (!(widthM <= 0.0006)) return 'blunt';
  if (apexFinish < FINISH.polished || widthM > 0.0003) return 'coarse';
  return widthM > 0.00012 ? 'fine' : 'keen';
}
