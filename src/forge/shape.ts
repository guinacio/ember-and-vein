/** Billet shape: stock creation and cross-section geometry queries. */
import type { BilletGeometrySummary, BilletShape, StockDims } from '../contracts/billet';
import { BILLET } from '../contracts/constants';

export const N = BILLET.stations;
export const R = BILLET.radial;

/** Scale at a point measured from the end of the bar. */
export function sectionScale(shape: BilletShape, fromEnd: number) {
  const cap = shape.endScale ?? 1;
  return cap + (1 - cap) * Math.max(0, Math.min(1, fromEnd / shape.ds[N-1]));
}

export function sectionCentre(shape: BilletShape, i: number, axis: 0 | 1, scale = 1) {
  return shape.offset[2*i + axis] + (i === N-1 && shape.endBias ? (1 - scale) * shape.endBias[axis] : 0);
}

/** Packed screen coordinates looking down the bar in its current roll. */
export function crossSection(shape: BilletShape, i: number, roll: number, scale = 1) {
  const c = Math.cos(roll), s = Math.sin(roll);
  const points: number[] = [];
  const ou = sectionCentre(shape,i,0,scale), ov = sectionCentre(shape,i,1,scale);
  for (let j = 0; j < R; j++) {
    const k = at(i,j);
    const u = shape.section[k]*scale+ou, v = shape.section[k+1]*scale+ov;
    points.push(u*c+v*s, u*s-v*c);
  }
  return points;
}

/** Offset of point j of station i in `section`. */
export function at(station: number, j: number): number {
  return (station * R + j) * 2;
}

/**
 * A rectangular bar. The outline is counter-clockwise in (u, v), four points per side starting at
 * each corner, so the rectangle is exact and every edge has the same length per side.
 */
export function createStock(dims: StockDims): BilletShape {
  const ds = new Float32Array(N).fill(dims.lengthM / N);
  const section = new Float32Array(N * R * 2);
  const hu = dims.widthM / 2;
  const hv = dims.thicknessM / 2;
  // Corners in CCW order, starting bottom-left.
  const corners: readonly (readonly [number, number])[] = [
    [-hu, -hv],
    [hu, -hv],
    [hu, hv],
    [-hu, hv],
  ];
  const perSide = R / 4;
  for (let i = 0; i < N; i++) {
    for (let side = 0; side < 4; side++) {
      const [au, av] = corners[side]!;
      const [bu, bv] = corners[(side + 1) % 4]!;
      for (let k = 0; k < perSide; k++) {
        const t = k / perSide;
        const o = at(i, side * perSide + k);
        section[o] = au + (bu - au) * t;
        section[o + 1] = av + (bv - av) * t;
      }
    }
  }
  return { ds, section, offset: new Float32Array(N * 2) };
}

/** Signed (shoelace) area of a station's outline; positive for CCW. */
export function sectionArea(section: Float32Array, station: number): number {
  let sum = 0;
  const base = at(station, 0);
  for (let j = 0; j < R; j++) {
    const a = base + j * 2;
    const b = base + ((j + 1) % R) * 2;
    sum += section[a]! * section[b + 1]! - section[b]! * section[a + 1]!;
  }
  return sum / 2;
}

export function sectionPerimeter(section: Float32Array, station: number): number {
  let sum = 0;
  const base = at(station, 0);
  for (let j = 0; j < R; j++) {
    const a = base + j * 2;
    const b = base + ((j + 1) % R) * 2;
    sum += Math.hypot(section[b]! - section[a]!, section[b + 1]! - section[a + 1]!);
  }
  return sum;
}

/** Moves a station's outline so its area centroid sits at its local origin (0, 0). */
export function recentre(section: Float32Array, station: number, preservePosition?: Float32Array): void {
  const base = at(station, 0);
  let a2 = 0;
  let cu = 0;
  let cv = 0;
  for (let j = 0; j < R; j++) {
    const a = base + j * 2;
    const b = base + ((j + 1) % R) * 2;
    const cross = section[a]! * section[b + 1]! - section[b]! * section[a + 1]!;
    a2 += cross;
    cu += (section[a]! + section[b]!) * cross;
    cv += (section[a + 1]! + section[b + 1]!) * cross;
  }
  if (!(Math.abs(a2) > 0)) return;
  cu /= 3 * a2;
  cv /= 3 * a2;
  if (preservePosition) {
    preservePosition[station*2] += cu;
    preservePosition[station*2+1] += cv;
  }
  for (let j = 0; j < R; j++) {
    section[base + j * 2] = section[base + j * 2]! - cu;
    section[base + j * 2 + 1] = section[base + j * 2 + 1]! - cv;
  }
}

/**
 * Minimum width of a convex CCW polygon given as packed (u, v) pairs in `pts[0 .. 2R)`.
 * For a convex polygon the minimum width is attained perpendicular to one of its edges.
 */
export function minWidth(pts: ArrayLike<number>, offset = 0): number {
  let best = Infinity;
  for (let j = 0; j < R; j++) {
    const a = offset + j * 2;
    const b = offset + ((j + 1) % R) * 2;
    const eu = pts[b]! - pts[a]!;
    const ev = pts[b + 1]! - pts[a + 1]!;
    const len = Math.hypot(eu, ev);
    if (len < 1e-9) continue;
    let far = 0;
    for (let k = 0; k < R; k++) {
      const p = offset + k * 2;
      const d = (eu * (pts[p + 1]! - pts[a + 1]!) - ev * (pts[p]! - pts[a]!)) / len;
      if (d > far) far = d;
    }
    if (far < best) best = far;
  }
  return best;
}

/** Slab-centre position of every station along the bar (m), written into `out`. Returns the length. */
export function stationCentres(ds: Float32Array, out: Float64Array): number {
  let x = 0;
  for (let i = 0; i < N; i++) {
    const d = ds[i]!;
    out[i] = x + d / 2;
    x += d;
  }
  return x;
}

export function lengthM(shape: BilletShape): number {
  let x = 0;
  for (let i = 0; i < N; i++) x += shape.ds[i]!;
  return x;
}

/** Integral of the squared linear scale over the slab, times its base area. */
export function meanArea(shape: BilletShape, i: number) {
  const area = sectionArea(shape.section, i);
  if (i !== N-1 || shape.endScale === undefined) return area;
  const s = shape.endScale;
  return area * (1 + s + s*s) / 3;
}

export function volumeM3(shape: BilletShape): number {
  let v = 0;
  for (let i = 0; i < N; i++) v += meanArea(shape, i) * shape.ds[i]!;
  return v;
}

export function summarize(shape: BilletShape): BilletGeometrySummary {
  const area = new Float32Array(N);
  const perimeter = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    area[i] = meanArea(shape, i);
    perimeter[i] = sectionPerimeter(shape.section, i);
  }
  perimeter[N-1] *= (1 + (shape.endScale ?? 1)) / 2;
  return { ds: new Float32Array(shape.ds), area, perimeter };
}
