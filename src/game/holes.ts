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

/**
 * Where the hole's own axis line enters and leaves station `i`'s outline: distances along the drilling direction from
 * the axis point nearest the centroid (m). A ground bevel or a wedge makes this shorter than the section's extent.
 * Falls back to the extent if the line misses the outline.
 */
export function chordAlong(shape: BilletShape, i: number, axisRad: number, acrossM: number): [number, number] {
  const du = Math.cos(axisRad), dv = Math.sin(axisRad);
  const [au, av] = acrossOf(axisRad);
  const cu = acrossM * au, cv = acrossM * av;
  let tIn = Infinity, tOut = -Infinity;
  for (let j = 0; j < R; j++) {
    const k = (i * R + j) * 2, n = (i * R + (j + 1) % R) * 2;
    const ax = shape.section[k]!, ay = shape.section[k + 1]!;
    const ex = shape.section[n]! - ax, ey = shape.section[n + 1]! - ay;
    const denom = ex * dv - ey * du;
    if (Math.abs(denom) < 1e-15) continue;
    const wx = cu - ax, wy = cv - ay;
    const along = (wx * dv - wy * du) / denom;
    if (along < -1e-9 || along > 1 + 1e-9) continue;
    const t = (wx * ey - wy * ex) / denom;
    tIn = Math.min(tIn, t);
    tOut = Math.max(tOut, t);
  }
  return tOut > tIn ? [tIn, tOut] : range(shape, i, du, dv);
}

/** How deep a hole must go to come through: the metal along its own axis line at its station (m). */
export function throughDepthM(shape: BilletShape, hole: Hole): number {
  const [tIn, tOut] = chordAlong(shape, hole.station, hole.axisRad, hole.acrossM);
  return tOut - tIn;
}

/**
 * How near the far face a bore or a saw cut counts as through (m): the one tolerance for both. The outline is
 * float32, so whole strokes that reach the depth exactly land up to a few nanometres short of the chord (2e-10 m on
 * 24 mm stock, 1.5e-9 m on 32 mm), and the bit would never be said to break through (D2).
 */
export const THROUGH_TOL_M = 1e-6;

export const isThrough = (shape: BilletShape, hole: Hole) => hole.depthM >= throughDepthM(shape, hole) - THROUGH_TOL_M;

/** Holes tang first, as the contract keeps them. */
export const sortHoles = (holes: Hole[]): Hole[] => holes.sort((a, b) => a.station - b.station || a.along01 - b.along01);

/**
 * Depth after the metal around a hole changed shape (a remap or a hot blow): a hole that was through stays through
 * the new chord, a blind one never goes deeper than the metal. Holes keep their size (docs/14).
 */
export function fitDepth(shape: BilletShape, hole: Hole, wasThrough: boolean, depthM = hole.depthM): Hole {
  const chord = throughDepthM(shape, hole);
  return { ...hole, depthM: wasThrough ? chord : Math.min(depthM, chord) };
}

/** Holes after a hot blow changed the sections; `through` is each hole's state before the blow. */
export function holesAfterStrike(holes: readonly Hole[], shape: BilletShape, through: readonly boolean[]): Hole[] {
  return sortHoles(holes.map((hole, k) => fitDepth(shape, hole, through[k] ?? false)));
}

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

/** True when the hole lies inside the bar: within its ends and, across, inside every station it spans. */
function holeInside(shape: BilletShape, hole: Hole): boolean {
  let length = 0;
  for (let i = 0; i < N; i++) length += shape.ds[i]!;
  const r = hole.diameterM / 2;
  const x = holeAtM(shape, hole);
  if (x - r < -1e-9 || x + r > length + 1e-9) return false;
  const [au, av] = acrossOf(hole.axisRad);
  const absolute = hole.acrossM + shape.offset[2 * hole.station]! * au + shape.offset[2 * hole.station + 1]! * av;
  let start = 0;
  for (let i = 0; i < N; i++) {
    const end = start + shape.ds[i]!;
    if (end > x - r && start < x + r) {
      const local = absolute - shape.offset[2 * i]! * au - shape.offset[2 * i + 1]! * av;
      const [low, high] = range(shape, i, au, av);
      if (local - r < low - 1e-9 || local + r > high + 1e-9) return false;
    }
    start = end;
  }
  return true;
}

/**
 * Where a point of the metal is after a `remove`: its distance into its old slab, carried to the new slab that holds that
 * metal (a saw cut or a trim shares a slab's kept part out over its children). A slab cut short loses metal on the tang
 * side when it is the first of several kept slabs, otherwise on the tip side. Null when the point's metal is gone.
 */
export function metalAfter(
  { station: s, along01 }: Readonly<Pick<Hole, 'station' | 'along01'>>, before: Readonly<BilletShape>, after: Readonly<BilletShape>, source: Uint8Array,
): { station: number; along01: number } | null {
  let first: number = N, last = -1;
  const children: number[] = [];
  for (let i = 0; i < N; i++) {
    first = Math.min(first, source[i]!);
    last = Math.max(last, source[i]!);
    if (source[i] === s) children.push(i);
  }
  if (children.length === 0) return null;
  const oldDs = before.ds[s]!;
  let kept = 0;
  for (const i of children) kept += after.ds[i]!;
  const tangLoss = s === first && first < last ? Math.max(0, oldDs - kept) : 0;
  const local = along01 * oldDs - tangLoss;
  if (local < -1e-12 || local > kept + 1e-12) return null;
  let start = 0;
  for (const i of children) {
    const ds = after.ds[i]!;
    if (local <= start + ds + 1e-12) return { station: i, along01: Math.max(0, Math.min(1, (local - start) / ds)) };
    start += ds;
  }
  return { station: children.at(-1)!, along01: 1 };
}

/**
 * Holes after a `remove`, by material position (`metalAfter`). A hole's offset across moves against the centroid's shift,
 * and a blind hole's depth follows its entry face when that face is ground. A hole is dropped when its centre's metal is
 * gone or a cut or ground face passed through it.
 */
export function remapHoles(holes: readonly Hole[], before: BilletShape, after: BilletShape, source: Uint8Array): Hole[] {
  const out: Hole[] = [];
  for (const hole of holes) {
    const s = hole.station;
    const at = metalAfter(hole, before, after, source);
    if (!at) continue;
    const { station, along01 } = at;
    const [au, av] = acrossOf(hole.axisRad);
    const du = after.offset[2 * station]! - before.offset[2 * s]!;
    const dv = after.offset[2 * station + 1]! - before.offset[2 * s + 1]!;
    const acrossM = hole.acrossM - (du * au + dv * av);
    // Distance of the entry face from the axis's fixed point, before and after (the point moves with the centroid).
    const entryBefore = chordAlong(before, s, hole.axisRad, hole.acrossM)[0];
    const entryAfter = chordAlong(after, station, hole.axisRad, acrossM)[0]
      + du * Math.cos(hole.axisRad) + dv * Math.sin(hole.axisRad);
    const ground = Math.max(0, entryAfter - entryBefore);
    const moved = fitDepth(after, { ...hole, station, along01, acrossM }, isThrough(before, hole), hole.depthM - ground);
    // A blind hole whose entry face was ground down to its bottom is gone.
    if (moved.depthM > 1e-9 && holeInside(after, moved)) out.push(moved);
  }
  return sortHoles(out);
}

/** What the brace does at a work point: deepen hole `index`, start `start`, or refuse with a reason. */
export type DrillPlan = { index: number } | { start: Hole } | { blocked: string };

/**
 * The brace at `atM`, drilling along `axisRad` (from the entry face inward) with a bit of `diameterM`: continue a
 * hole the bit is already in, or start one where the wall rule allows, up to `MAX_HOLES`.
 */
export function planDrill(shape: BilletShape, holes: readonly Hole[], atM: number, axisRad: number, diameterM: number): DrillPlan {
  const axis = normalAngle(axisRad);
  // The bit is in a hole when it is over it and drilling along its axis, from either face.
  const index = holes.findIndex((hole) => Math.abs(holeAtM(shape, hole) - atM) < hole.diameterM / 2
    && Math.abs(Math.sin(hole.axisRad - axis)) < 0.05);
  if (index >= 0) {
    const hole = holes[index]!;
    if (isThrough(shape, hole)) return { blocked: 'That hole is through.' };
    if (Math.cos(hole.axisRad - axis) < 0) return { blocked: 'Drill that hole from the face it was started on.' };
    return { index };
  }
  // How much further along the bar the bit must go to clear the wall to the hole it is nearest to wanting.
  const shortM = holes.reduce((most, hole) =>
    Math.max(most, hole.diameterM / 2 + diameterM / 2 + HOLE_WALL_M - Math.abs(holeAtM(shape, hole) - atM)), 0);
  // A nanometre of slack: moving exactly the distance read must clear it, rounding aside.
  if (shortM > 1e-9) {
    // Up to the next tenth, so moving the distance read is enough.
    const moveMm = Math.max(1, Math.ceil(shortM * 1e4 - 1e-6)) / 10;
    return { blocked: `Too near another hole: move ${moveMm.toFixed(1)} mm further from it.` };
  }
  if (holes.length >= MAX_HOLES) return { blocked: `No room for more than ${MAX_HOLES} holes.` };
  const { station, along01 } = locate(shape, atM);
  const start: Hole = { station, along01, axisRad: axis, acrossM: 0, diameterM, depthM: 0 };
  const blocked = holeBlocked(shape, start);
  return blocked ? { blocked } : { start };
}

const mm = (m: number, digits = 1) => (m * 1000).toFixed(digits);

/** The holes in words, through ones apart from bores only started: `no holes`, `1 through · 3 started`. */
export function holeCount(shape: BilletShape, holes: readonly Hole[]): string {
  if (holes.length === 0) return 'no holes';
  const through = holes.filter((hole) => isThrough(shape, hole)).length;
  const started = holes.length - through;
  if (started === 0) return `${through} through`;
  return through === 0 ? `${started} started, none through` : `${through} through · ${started} started`;
}
/** A bit or hole size as it is named: `5 mm`. */
const sizeMm = (diameterM: number) => `${Number(mm(diameterM))} mm`;

/**
 * What the smith reads at the brace, from the plan for the work point: how deep the hole under the bit is against
 * the metal it has to go through (`5 mm hole · 0.7 / 6.0 mm deep`: the hole's size, which a stroke deepens whatever
 * bit is in the brace), what a new hole would have to go through (`new 5 mm hole · 0 / 6.0 mm`), or why the bit
 * cannot go here. `count` tells a dimple from a hole: a bore is a hole only once it is through
 * (`1 through · 3 started`, `2 started, none through`).
 */
export function drillReadout(shape: BilletShape, holes: readonly Hole[], plan: DrillPlan): { work: string; count: string } {
  const count = holeCount(shape, holes);
  if ('blocked' in plan) return { work: plan.blocked, count };
  if ('start' in plan) {
    return { work: `new ${sizeMm(plan.start.diameterM)} hole · 0 / ${mm(throughDepthM(shape, plan.start))} mm`, count };
  }
  const hole = holes[plan.index]!;
  const chord = throughDepthM(shape, hole);
  const of = mm(chord);
  let deep = mm(Math.min(hole.depthM, chord));
  // Rounded to a tenth, a blind hole within 0.05 mm of breaking through would read as deep as the metal: it reads a
  // tenth short of it until it is through.
  if (deep === of && !isThrough(shape, hole)) deep = (Number(of) - 0.1).toFixed(1);
  return { work: `${sizeMm(hole.diameterM)} hole · ${deep} / ${of} mm deep`, count };
}

/** A hole as the billet shader draws it (contracts/world.ts `HoleView`), in billet-local mesh space. */
export function holeView(shape: BilletShape, hole: Hole): HoleView {
  const du = Math.cos(hole.axisRad), dv = Math.sin(hole.axisRad);
  const [au, av] = acrossOf(hole.axisRad);
  const i = hole.station;
  // A point on the axis, in the bar frame, then along the axis to where it enters the outline.
  const cu = shape.offset[2 * i]! + hole.acrossM * au, cv = shape.offset[2 * i + 1]! + hole.acrossM * av;
  const [tIn, tOut] = chordAlong(shape, i, hole.axisRad, hole.acrossM);
  const eu = cu + du * tIn, ev = cv + dv * tIn;
  const through = hole.depthM >= tOut - tIn - THROUGH_TOL_M;
  return {
    entry: [holeAtM(shape, hole), ev, eu], axis: [0, dv, du], radiusM: hole.diameterM / 2,
    depthM: Math.min(hole.depthM, tOut - tIn), through,
  };
}

/** Where the bit's point is in a hole (bar frame: along the bar, u, v): at the bottom of the bore. */
export function holeTip(shape: BilletShape, hole: Hole): { x: number; u: number; v: number } {
  const view = holeView(shape, hole);
  return { x: view.entry[0], u: view.entry[2] + view.axis[2] * view.depthM, v: view.entry[1] + view.axis[1] * view.depthM };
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
