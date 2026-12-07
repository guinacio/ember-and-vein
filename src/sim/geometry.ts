/** Per-station geometry the thermal solver works from. */
import type { BilletGeometrySummary } from '../contracts/billet';
import { BILLET, STOCK } from '../contracts/constants';
import { GEOMETRY_FLOOR, SHELLS, STEEL } from './tuning';

export interface StationGeometry {
  readonly n: number;
  ds: Float64Array;
  area: Float64Array;
  perimeter: Float64Array;
  /** Station mass (kg). Conserved by strikes, so temperatures carry over unchanged. */
  mass: Float64Array;
  /** Surface↔core conduction distance (m). */
  coreDistance: Float64Array;
  /** Station extent along the bar as a fraction of its length. */
  start01: Float64Array;
  end01: Float64Array;
}

function usable(values: Float32Array, n: number): boolean {
  if (values.length !== n) return false;
  for (let i = 0; i < n; i++) if (!(values[i]! > 0) || !Number.isFinite(values[i]!)) return false;
  return true;
}

/**
 * Validates the summary; returns null when it has the wrong station count or a value that is not a
 * positive finite number. Tiny positive values are floored so thin sections stay finite.
 */
export function buildGeometry(summary: BilletGeometrySummary): StationGeometry | null {
  const n = BILLET.stations;
  if (!usable(summary.ds, n) || !usable(summary.area, n) || !usable(summary.perimeter, n)) return null;
  const g: StationGeometry = {
    n,
    ds: new Float64Array(n),
    area: new Float64Array(n),
    perimeter: new Float64Array(n),
    mass: new Float64Array(n),
    coreDistance: new Float64Array(n),
    start01: new Float64Array(n),
    end01: new Float64Array(n),
  };
  let length = 0;
  for (let i = 0; i < n; i++) {
    const ds = Math.max(summary.ds[i]!, GEOMETRY_FLOOR.dsM);
    const area = Math.max(summary.area[i]!, GEOMETRY_FLOOR.areaM2);
    const perimeter = Math.max(summary.perimeter[i]!, GEOMETRY_FLOOR.perimeterM);
    g.ds[i] = ds;
    g.area[i] = area;
    g.perimeter[i] = perimeter;
    g.mass[i] = STEEL.densityKgM3 * area * ds;
    // Half the depth of a slab, a quarter of a square's side: the distance between shell centroids.
    g.coreDistance[i] = Math.max(area / perimeter, SHELLS.minCoreDistanceM);
    length += ds;
  }
  let s = 0;
  for (let i = 0; i < n; i++) {
    g.start01[i] = s / length;
    s += g.ds[i]!;
    g.end01[i] = s / length;
  }
  return g;
}

/** The starting bar: a straight rectangular STOCK bar split into equal stations. */
export function stockSummary(): BilletGeometrySummary {
  const n = BILLET.stations;
  return {
    ds: new Float32Array(n).fill(STOCK.lengthM / n),
    area: new Float32Array(n).fill(STOCK.widthM * STOCK.thicknessM),
    perimeter: new Float32Array(n).fill(2 * (STOCK.widthM + STOCK.thicknessM)),
  };
}

/** Fraction of each station lying inside [from01, to01]. */
export function coverage(g: StationGeometry, from01: number, to01: number, out: Float64Array): void {
  let a = Number.isFinite(from01) ? Math.min(1, Math.max(0, from01)) : 0;
  let b = Number.isFinite(to01) ? Math.min(1, Math.max(0, to01)) : 0;
  if (a > b) [a, b] = [b, a];
  for (let i = 0; i < g.n; i++) {
    const s0 = g.start01[i]!;
    const s1 = g.end01[i]!;
    const overlap = Math.min(b, s1) - Math.max(a, s0);
    out[i] = overlap <= 0 ? 0 : s1 > s0 ? Math.min(1, overlap / (s1 - s0)) : 1;
  }
}
