/**
 * Station outline operations shared by every tool that removes or presses material: cuts now,
 * and later die strikes, hot cuts, files and the grindstone. An outline is a station's R convex
 * CCW points in `BilletShape.section`.
 */
import type { BilletShape } from '../contracts/billet';
import { FRESH_FACET } from '../contracts/station';
import { at, N, R } from './shape';

/** A point of a clipped outline. `index` is its fractional position along the source outline. */
export interface OutlinePoint {
  u: number;
  v: number;
  index: number;
  /** Lies on the clipping plane, so an edge between two such corners is the fresh face. */
  onPlane: boolean;
}

/** Lowest and highest projection of station `i`'s outline onto the direction (du, dv). */
export function projectRange(section: Float32Array, i: number, du: number, dv: number): [number, number] {
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < R; j++) {
    const k = at(i,j);
    const d = section[k]*du + section[k+1]*dv;
    low = Math.min(low,d);
    high = Math.max(high,d);
  }
  return [low, high];
}

/**
 * Clips station `i`'s outline to a·u + b·v <= limit without writing it back. Kept vertices keep
 * their integer index and each crossing gets a fractional one, so per-edge data can follow.
 */
export function clipOutline(section: Float32Array, i: number, a: number, b: number, limit: number) {
  const points: OutlinePoint[] = [];
  let removed = false;
  // A Float32 vertex on the preview boundary can round just outside it.
  // Classify it consistently on both edges so the corner cannot disappear.
  const distance = (u: number, v: number) => {
    const d = u*a + v*b - limit;
    return Math.abs(d) < 1e-8 ? 0 : d;
  };
  for (let j = 0; j < R; j++) {
    const k = at(i,j), next = at(i,(j+1)%R);
    const u = section[k], v = section[k+1];
    const du = section[next]-u, dv = section[next+1]-v;
    const d = distance(u,v), e = distance(section[next],section[next+1]);
    if (d <= 0) points.push({ u, v, index: j, onPlane: d === 0 });
    if (d > 1e-8) removed = true;
    if (d*e < 0) {
      const t = d/(d-e), pu = u+t*du, pv = v+t*dv;
      points.push({ u: pu, v: pv, index: j+t, onPlane: distance(pu,pv) === 0 });
    }
  }
  return { points, removed };
}

/**
 * Writes a clipped outline back into station `i`'s R slots: keeps the real corners, then spreads
 * the slots evenly over the straight spans between them. Edges between two on-plane corners are
 * marked exposed in `cutEdges`; every other edge keeps the flag of the source edge it came from.
 * With `slots` (N * R), it also records which source edge each new edge came from, or
 * `FRESH_FACET`, so per-edge state such as surface finish can follow (contracts/station.ts).
 * More than R corners: the most nearly collinear (smallest triangle with its neighbours) are dropped until R
 * remain, which keeps the outline convex and inside the clip. Returns false, leaving the shape untouched, when
 * there are fewer than 3 corners.
 */
export function resampleCorners(shape: BilletShape, i: number, points: readonly OutlinePoint[], slots?: Uint8Array): boolean {
  const { section } = shape;
  const corners = points.filter((p,j) => {
    const prev = points[(j+points.length-1)%points.length], next = points[(j+1)%points.length];
    const x = p.u-prev.u, y = p.v-prev.v, dx = next.u-p.u, dy = next.v-p.v;
    return x*dy-y*dx > 1e-5 * Math.hypot(x,y)*Math.hypot(dx,dy);
  });
  while (corners.length > R) {
    let flattest = 0, least = Infinity;
    for (let j = 0; j < corners.length; j++) {
      const prev = corners[(j+corners.length-1)%corners.length], p = corners[j], next = corners[(j+1)%corners.length];
      const area = Math.abs((p.u-prev.u)*(next.v-p.v)-(p.v-prev.v)*(next.u-p.u));
      if (area < least) { least = area; flattest = j; }
    }
    corners.splice(flattest, 1);
  }
  if (corners.length < 3) return false;
  // Assign slots in a unit box so a change in aspect ratio along the bar
  // cannot twist a facet into its neighbour. Keep the actual points in metres.
  // The box is the outline before this edit.
  const [u0, u1] = projectRange(section, i, 1, 0), [v0, v1] = projectRange(section, i, 0, 1);
  const spanU = u1-u0, spanV = v1-v0;
  const exposed = shape.cutEdges ??= new Uint8Array(N*R);
  const previous = exposed.slice(i*R, (i+1)*R);
  const ordered = corners.map((p,j) => {
    const prev = corners[(j+corners.length-1)%corners.length], next = corners[(j+1)%corners.length];
    const from = Math.atan2((prev.u-p.u)/spanU, (p.v-prev.v)/spanV);
    const to = Math.atan2((p.u-next.u)/spanU, (next.v-p.v)/spanV);
    const angle = Math.atan2(Math.sin(from)+Math.sin(to),Math.cos(from)+Math.cos(to));
    // Stock corner zero points to -135 degrees. Wrap between slots R-1 and 0.
    const order = ((angle/(2*Math.PI)+1.375)*R+.5)%R-.5;
    return { ...p, slot: Math.round(order), order };
  }).sort((p,q)=>p.order-q.order);
  const first = ordered[0].slot;
  let slot = first;
  for (let j = 0; j < corners.length; j++) {
    const p = ordered[j], q = ordered[(j+1)%ordered.length];
    const fresh = p.onPlane && q.onPlane;
    const end = j+1 === corners.length ? first+R :
      Math.min(first+R-(corners.length-j-1), Math.max(slot+1, q.slot));
    for (let s = slot; s < end; s++) {
      const k = at(i,s%R), t = (s-slot)/(end-slot);
      section[k] = p.u + t*(q.u-p.u);
      section[k+1] = p.v + t*(q.v-p.v);
      exposed[i*R+s%R] = fresh ? 1 : previous[Math.floor(p.index)];
      if (slots) slots[i*R+s%R] = fresh ? FRESH_FACET : Math.floor(p.index);
    }
    slot = end;
  }
  return true;
}
