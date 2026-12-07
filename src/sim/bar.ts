/** The billet's thermal and damage state, per station. */
import type { BilletGeometrySummary } from '../contracts/billet';
import { BILLET, TEMP_K } from '../contracts/constants';
import { buildGeometry, stockSummary, type StationGeometry } from './geometry';
import { SCALE } from './tuning';

export interface BarState {
  readonly n: number;
  carbonPct: number;
  geometry: StationGeometry;
  surfaceK: Float64Array;
  coreK: Float64Array;
  scale01: Float64Array;
  workHardening: Float64Array;
  crack: Float64Array;
  burn: Float64Array;
}

/** A fresh bar at ambient. Falls back to STOCK geometry when the summary is unusable. */
export function createBar(summary: BilletGeometrySummary = stockSummary(), carbonPct = 0.2): BarState {
  const n = BILLET.stations;
  const geometry = buildGeometry(summary) ?? buildGeometry(stockSummary())!;
  return {
    n,
    carbonPct: Number.isFinite(carbonPct) ? Math.min(2.1, Math.max(0, carbonPct)) : 0.2,
    geometry,
    surfaceK: new Float64Array(n).fill(TEMP_K.ambient),
    coreK: new Float64Array(n).fill(TEMP_K.ambient),
    scale01: new Float64Array(n).fill(SCALE.fresh01),
    workHardening: new Float64Array(n),
    crack: new Float64Array(n),
    burn: new Float64Array(n),
  };
}
