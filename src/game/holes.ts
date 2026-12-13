/**
 * Holes (M6): drilled across the piece and kept beside the shape (contracts/workpiece.ts `Hole`). Pure rules:
 * where a hole sits in the bar, whether a new one fits, how holes follow a `remove`, and reading them from a save.
 */
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import type { HoleView } from '../contracts/world';
import { MAX_HOLES, type Hole } from '../contracts/workpiece';

const N = BILLET.stations;
const R = BILLET.radial;
const TAU = 2 * Math.PI;

/** Brace drill: depth per full turn of the brace (m). A gameplay constant. */
export const DRILL_M_PER_TURN = 0.0004;
/** Material left around a hole, on every side and from either end of the bar (m). */
export const HOLE_WALL_M = 0.0015;
/** The bits in the brace's roll: a tang hole and a pin hole. */
export const DRILL_BITS_M = [0.005, 0.003] as const;

export const normalAngle = (rad: number) => ((rad % TAU) + TAU) % TAU;

/** Unit vector across the axis, along which `acrossM` is measured. */
export const acrossOf = (axisRad: number): [number, number] => [-Math.sin(axisRad), Math.cos(axisRad)];

/** Distance of a hole's centre from the tang end (m). */
export function holeAtM(shape: BilletShape, hole: Hole): number {
  let x = 0;
  for (let i = 0; i < hole.station; i++) x += shape.ds[i]!;
  return x + hole.along01 * shape.ds[hole.station]!;
}

/** The station holding `atM`, and the fraction through its slab. */
export function locate(shape: BilletShape, atM: number): { station: number; along01: number } {
  let start = 0;
  for (let i = 0; i < N; i++) {
    const ds = shape.ds[i]!;
    if (atM <= start + ds || i === N - 1) return { station: i, along01: Math.max(0, Math.min(1, (atM - start) / ds)) };
    start += ds;
  }
  return { station: N - 1, along01: 1 };
}

/** Lowest and highest projection of station `i`'s outline onto (du, dv), relative to its centroid. */
function range(shape: BilletShape, i: number, du: number, dv: number): [number, number] {
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < R; j++) {
    const k = (i * R + j) * 2;
    const d = shape.section[k]! * du + shape.section[k + 1]! * dv;
    low = Math.min(low, d);
    high = Math.max(high, d);
  }
  return [low, high];
}

/** How deep a hole must go to come through: the section's extent along its axis at its station (m). */
export function throughDepthM(shape: BilletShape, hole: Hole): number {
  const [low, high] = range(shape, hole.station, Math.cos(hole.axisRad), Math.sin(hole.axisRad));
  return high - low;
}

export const isThrough = (shape: BilletShape, hole: Hole) => hole.depthM >= throughDepthM(shape, hole) - 1e-9;

/**
 * Why a hole cannot go here, or null if it fits: it keeps `HOLE_WALL_M` of metal on every side, in every station
 * it passes through, and from both ends of the bar.
 */
export function holeBlocked(shape: BilletShape, hole: Hole): string | null {
  let length = 0;
  for (let i = 0; i < N; i++) length += shape.ds[i]!;
  const r = hole.diameterM / 2;
  const x = holeAtM(shape, hole);
  if (x - r - HOLE_WALL_M < 0 || x + r + HOLE_WALL_M > length) return 'Too near the end of the bar';
  const [au, av] = acrossOf(hole.axisRad);
  // The axis's absolute position across, measured from the tong axis.
  const absolute = hole.acrossM + shape.offset[2 * hole.station]! * au + shape.offset[2 * hole.station + 1]! * av;
  let start = 0;
  for (let i = 0; i < N; i++) {
    const end = start + shape.ds[i]!;
    if (end > x - r - HOLE_WALL_M && start < x + r + HOLE_WALL_M) {
      const local = absolute - shape.offset[2 * i]! * au - shape.offset[2 * i + 1]! * av;
      const [low, high] = range(shape, i, au, av);
      if (local - r - HOLE_WALL_M < low || local + r + HOLE_WALL_M > high) return 'Too little metal around it for a hole';
    }
    start = end;
  }
  return null;
}

/**
 * Holes after a `remove`. A hole keeps its place in the material: its distance along its old slab is carried to the
 * new slab that holds that material (slabs split by a trim share it out), so its distance from the tang end follows
 * any material cut from the tang end. Its offset across moves against the centroid's shift. A hole is dropped when
 * its slab is gone or a cut passed through it (the slab came back shorter).
 */
export function remapHoles(holes: readonly Hole[], before: BilletShape, after: BilletShape, source: Uint8Array): Hole[] {
  const out: Hole[] = [];
  for (const hole of holes) {
    const s = hole.station;
    const children: number[] = [];
    for (let i = 0; i < N; i++) if (source[i] === s) children.push(i);
    if (children.length === 0) continue;
    const oldDs = before.ds[s]!;
    let kept = 0;
    for (const i of children) kept += after.ds[i]!;
    if (kept < oldDs * (1 - 1e-6)) continue;
    const local = hole.along01 * kept;
    let start = 0;
    let station = children.at(-1)!, along01 = 1;
    for (const i of children) {
      const ds = after.ds[i]!;
      if (local <= start + ds + 1e-12) {
        station = i;
        along01 = Math.max(0, Math.min(1, (local - start) / ds));
        break;
      }
      start += ds;
    }
    const [au, av] = acrossOf(hole.axisRad);
    const du = after.offset[2 * station]! - before.offset[2 * s]!;
    const dv = after.offset[2 * station + 1]! - before.offset[2 * s + 1]!;
    out.push({ ...hole, station, along01, acrossM: hole.acrossM - (du * au + dv * av) });
  }
  return out;
}

/** What the brace does at a work point: deepen hole `index`, start `start`, or refuse with a reason. */
export type DrillPlan = { index: number } | { start: Hole } | { blocked: string };

/**
 * The brace at `atM`, drilling along `axisRad` (from the entry face inward) with a bit of `diameterM`: continue a
 * hole the bit is already in, or start one where the wall rule allows, up to `MAX_HOLES`.
 */
export function planDrill(shape: BilletShape, holes: readonly Hole[], atM: number, axisRad: number, diameterM: number): DrillPlan {
  const axis = normalAngle(axisRad);
  const index = holes.findIndex((hole) => Math.abs(holeAtM(shape, hole) - atM) < hole.diameterM / 2
    && Math.abs(normalAngle(hole.axisRad - axis + Math.PI) - Math.PI) < 0.05);
  if (index >= 0) return isThrough(shape, holes[index]!) ? { blocked: 'That hole is through.' } : { index };
  if (holes.length >= MAX_HOLES) return { blocked: `No room for more than ${MAX_HOLES} holes.` };
  const { station, along01 } = locate(shape, atM);
  const start: Hole = { station, along01, axisRad: axis, acrossM: 0, diameterM, depthM: 0 };
  const blocked = holeBlocked(shape, start);
  return blocked ? { blocked } : { start };
}

/** A hole as the billet shader draws it (contracts/world.ts `HoleView`), in billet-local mesh space. */
export function holeView(shape: BilletShape, hole: Hole): HoleView {
  const du = Math.cos(hole.axisRad), dv = Math.sin(hole.axisRad);
  const [au, av] = acrossOf(hole.axisRad);
  const i = hole.station;
  // A point on the axis, in the bar frame, then back along the axis to where it enters the outline.
  const cu = shape.offset[2 * i]! + hole.acrossM * au, cv = shape.offset[2 * i + 1]! + hole.acrossM * av;
  let back = 0;
  for (let j = 0; j < R; j++) {
    const k = (i * R + j) * 2;
    back = Math.max(back, -((shape.section[k]! + shape.offset[2 * i]! - cu) * du + (shape.section[k + 1]! + shape.offset[2 * i + 1]! - cv) * dv));
  }
  const eu = cu - du * back, ev = cv - dv * back;
  return { entry: [holeAtM(shape, hole), ev, eu], axis: [0, dv, du], radiusM: hole.diameterM / 2, depthM: hole.depthM };
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Checks `piece.holes` from a save and normalises each `axisRad` into [0, 2π), in place. Absent is fine; anything
 * malformed (not an array, more than `MAX_HOLES`, a bad field) fails, which rejects the save as `parseSave` does
 * for any other malformed field.
 */
export function parseHoles(piece: Obj): boolean {
  const { holes } = piece;
  if (holes === undefined) return true;
  if (!Array.isArray(holes) || holes.length > MAX_HOLES) return false;
  for (const h of holes) {
    if (!isObj(h) || !finite(h.station) || !Number.isInteger(h.station) || h.station < 0 || h.station >= N) return false;
    if (!finite(h.along01) || h.along01 < 0 || h.along01 > 1) return false;
    if (!finite(h.axisRad) || !finite(h.acrossM) || !finite(h.depthM) || h.depthM < 0) return false;
    if (!finite(h.diameterM) || !(h.diameterM > 0) || h.diameterM > 0.05) return false;
    h.axisRad = normalAngle(h.axisRad);
  }
  return true;
}
