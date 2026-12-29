/**
 * Convex solids made of planes (docs/03 §2.2). Everything done to a block is a cut by one more plane, so a block never
 * has a hollow. A solid never changes: a cut gives a new one.
 */
import type { PlaneKind, Vec3 } from '../contracts/rock';
import { add, cross, dot, scale, sub, unit } from './vec';

/** Rock lies where `n · x <= d`. */
export interface Plane {
  n: Vec3;
  d: number;
  kind: PlaneKind;
  /** What holds the two sides together while nothing has opened it (Pa). */
  bond: number;
  /** The end of the hill: what lies beyond cannot be seen or moved. */
  outside?: true;
  /** How much of the crack along it was open before anybody came: 0 sound, 1 through. */
  open01?: number;
}
export interface Face {
  /** Index into the planes of whoever owns the solid. */
  plane: number;
  n: Vec3;
  /** Corners, anticlockwise seen from outside. */
  loop: readonly Vec3[];
}
export interface Solid {
  faces: readonly Face[];
  volume: number;
  centre: Vec3;
  min: Vec3;
  max: Vec3;
}

export const MAX_FACES = 24;
/** Thinner than this is nothing (m). */
const THIN = 1e-7;

/** Twice the area of a loop, as a vector along its normal. */
const doubleArea = (loop: readonly Vec3[]): Vec3 => {
  let sum: Vec3 = [0, 0, 0];
  for (let i = 1; i + 1 < loop.length; i++) sum = add(sum, cross(sub(loop[i]!, loop[0]!), sub(loop[i + 1]!, loop[0]!)));
  return sum;
};
export const areaOf = (loop: readonly Vec3[], n: Vec3): number => Math.abs(dot(doubleArea(loop), n)) / 2;
export const middleOf = (loop: readonly Vec3[]): Vec3 => scale(loop.reduce<Vec3>((a, b) => add(a, b), [0, 0, 0]), 1 / loop.length);

/** The part of a loop where `n · x <= d`. */
export function clipLoop(loop: readonly Vec3[], n: Vec3, d: number, cuts?: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!, b = loop[(i + 1) % loop.length]!;
    const da = dot(n, a) - d, db = dot(n, b) - d;
    if (da <= THIN) out.push(a);
    if (cuts && Math.abs(da) <= THIN) cuts.push(a);
    if ((da > THIN && db < -THIN) || (da < -THIN && db > THIN)) {
      const p = add(a, sub(b, a), da / (da - db));
      out.push(p);
      cuts?.push(p);
    }
  }
  return out.length > 2 ? out : [];
}

export function solidOf(faces: readonly Face[]): Solid | null {
  if (faces.length < 4) return null;
  const from = faces[0]!.loop[0]!;
  let volume = 0;
  let centre: Vec3 = [0, 0, 0];
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { loop } of faces) {
    for (const p of loop) for (let i = 0; i < 3; i++) {
      if (p[i]! < min[i]!) min[i] = p[i]!;
      if (p[i]! > max[i]!) max[i] = p[i]!;
    }
    const a = sub(loop[0]!, from);
    for (let i = 1; i + 1 < loop.length; i++) {
      const b = sub(loop[i]!, from), c = sub(loop[i + 1]!, from);
      const v = dot(a, cross(b, c)) / 6;
      volume += v;
      centre = add(centre, add(add(a, b), c), v / 4);
    }
  }
  return volume > 1e-9 ? { faces, volume, centre: add(from, centre, 1 / volume), min, max } : null;
}

/** What is left of `solid` on the inner side of a plane, or null. Gives back the same solid if the plane misses it. */
export function cut(solid: Solid, plane: Pick<Plane, 'n' | 'd'>, index: number): Solid | null {
  const { n, d } = plane;
  // Most cuts miss: the bounds say so at once.
  let most = 0;
  for (let i = 0; i < 3; i++) most += n[i]! * (n[i]! > 0 ? solid.max : solid.min)[i]!;
  if (most <= d) return solid;
  let over = false, under = false;
  for (const { loop } of solid.faces) for (const p of loop) {
    const at = dot(n, p) - d;
    if (at > THIN) over = true;
    else if (at < -THIN) under = true;
  }
  if (!over) return solid;
  if (!under) return null;
  const faces: Face[] = [];
  const rim: Vec3[] = [];
  for (const face of solid.faces) {
    const loop = clipLoop(face.loop, n, d, rim);
    if (loop.length && areaOf(loop, face.n) > 1e-9) faces.push(loop.length === face.loop.length && loop.every((p, i) => p === face.loop[i]) ? face : { ...face, loop });
  }
  // The new face: every point where the plane crossed an edge, in order round their middle.
  const middle = middleOf(rim);
  const e1 = unit(Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0])), e2 = cross(n, e1);
  const loop: Vec3[] = [];
  for (const { p } of rim.map((p) => ({ p, a: Math.atan2(dot(sub(p, middle), e2), dot(sub(p, middle), e1)) })).sort((a, b) => a.a - b.a)) {
    const last = loop[loop.length - 1];
    if (!last || dot(sub(p, last), sub(p, last)) > 1e-12) loop.push(p);
  }
  if (loop.length > 1 && dot(sub(loop[0]!, loop[loop.length - 1]!), sub(loop[0]!, loop[loop.length - 1]!)) <= 1e-12) loop.pop();
  if (loop.length > 2) faces.push({ plane: index, n, loop });
  return solidOf(faces);
}

/** An upright box. Its planes count from `first`: -x, +x, -y, +y, -z, +z. */
export function box(min: Vec3, max: Vec3, first = 0): Solid {
  const p = (x: number, y: number, z: number): Vec3 => [(x ? max : min)[0], (y ? max : min)[1], (z ? max : min)[2]];
  const face = (i: number, n: Vec3, ...loop: Vec3[]): Face => ({ plane: first + i, n, loop });
  return solidOf([
    face(0, [-1, 0, 0], p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)), face(1, [1, 0, 0], p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)),
    face(2, [0, -1, 0], p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)), face(3, [0, 1, 0], p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)),
    face(4, [0, 0, -1], p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)), face(5, [0, 0, 1], p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)),
  ])!;
}

export const contains = (solid: Solid, p: Vec3, slack = 0): boolean =>
  solid.faces.every(({ n, loop }) => dot(n, p) <= dot(n, loop[0]!) + slack);
/** The faces as numbers in a row, four each: the normal and how far out the face lies. For what asks thousands of times. */
const sides = new WeakMap<Solid, Float64Array>();
export function sidesOf(solid: Solid): Float64Array {
  let out = sides.get(solid);
  if (!out) sides.set(solid, (out = new Float64Array(solid.faces.flatMap(({ n, loop }) => [n[0], n[1], n[2], dot(n, loop[0]!)]))));
  return out;
}
/** How far the solid reaches along `n`. */
export function reach(solid: Solid, n: Vec3): [number, number] {
  let min = Infinity, max = -Infinity;
  for (const { loop } of solid.faces) for (const p of loop) {
    const at = dot(n, p);
    if (at < min) min = at;
    if (at > max) max = at;
  }
  return [min, max];
}
/** Corners, each once. */
export function cornersOf(solid: Solid): Vec3[] {
  const seen: Vec3[] = [];
  for (const { loop } of solid.faces) for (const p of loop) if (!seen.some((q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1e-6)) seen.push(p);
  return seen;
}
/** Area of the cut a plane would make. */
export function sectionArea(solid: Solid, n: Vec3, d: number): number {
  const part = cut(solid, { n, d }, -1);
  const face = part?.faces.find((one) => one.plane === -1);
  return face ? areaOf(face.loop, n) : 0;
}
/** Where `n · x = d` must lie to take `volume` off the end that `n` points to. */
export function planeTaking(solid: Solid, n: Vec3, volume: number): number {
  let [lo, hi] = reach(solid, n);
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const left = cut(solid, { n, d: mid }, -1)?.volume ?? 0;
    if (solid.volume - left > volume) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
/** Distance along a ray to where it enters the solid, or null. */
export function rayInto(solid: Solid, from: Vec3, dir: Vec3): number | null {
  let near = 0, far = Infinity;
  for (const { n, loop } of solid.faces) {
    const along = dot(n, dir), gap = dot(n, loop[0]!) - dot(n, from);
    if (Math.abs(along) < 1e-12) {
      if (gap < 0) return null;
    } else if (along < 0) near = Math.max(near, gap / along);
    else far = Math.min(far, gap / along);
  }
  return near <= far ? near : null;
}
