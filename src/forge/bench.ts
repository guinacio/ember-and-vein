/**
 * Bench work (M6): material removal by files, stones, the grindstone and the hacksaw, on top of the shared
 * section operations in `section.ts`. Pure and deterministic.
 *
 * A removal tool is a half-space in the bar's own frame. With the piece rolled by φ and the tool tilted by θ about
 * the bar, the tool face's outward normal in the section plane is
 *
 *   up(φ) = (-sin φ, cos φ),   across(φ) = (cos φ, sin φ),   n = up · cos θ + across · sin θ
 *
 * (`up` is the face a hammer blow compresses, as in `StrikeInput`). The tool keeps material where n · p ≤ L, with p
 * a point of the outline in the bar frame (section point plus the station's offset). A flat tool rides on the
 * highest material under it, so L is the band's high point less the bite, and repeated strokes at one angle
 * converge to one plane.
 */
import type { BilletShape } from '../contracts/billet';
import { FRESH_FACET } from '../contracts/station';
import { clipOutline, projectRange, resampleCorners } from './section';
import { at, lengthM, minWidth, N, R, recentre, sectionArea, volumeM3 } from './shape';

/** Outward normal (u, v) of a tool face for roll φ and tilt θ. */
export function toolNormal(rollRad: number, tiltRad: number): [number, number] {
  const c = Math.cos(rollRad), s = Math.sin(rollRad);
  const ct = Math.cos(tiltRad), st = Math.sin(tiltRad);
  return [-s * ct + c * st, c * ct + s * st];
}

/** The station whose slab holds `atM` (metres from the tang end). */
export function stationAt(shape: BilletShape, atM: number): number {
  let end = 0;
  for (let i = 0; i < N; i++) {
    end += shape.ds[i]!;
    if (atM <= end) return i;
  }
  return N - 1;
}

/** Stations whose slab overlaps [fromM, toM], with the overlap length of each (m). */
export function stationsIn(shape: BilletShape, fromM: number, toM: number): { station: number; overlapM: number }[] {
  const out: { station: number; overlapM: number }[] = [];
  let start = 0;
  for (let i = 0; i < N; i++) {
    const end = start + shape.ds[i]!;
    const overlap = Math.min(end, toM) - Math.max(start, fromM);
    if (overlap > 0) out.push({ station: i, overlapM: overlap });
    start = end;
  }
  return out;
}

/** Highest projection of station `i`'s outline onto (nu, nv), in the bar frame (offset included). */
export function supportOf(shape: BilletShape, i: number, nu: number, nv: number): number {
  return projectRange(shape.section, i, nu, nv)[1] + nu * shape.offset[2 * i]! + nv * shape.offset[2 * i + 1]!;
}

/** Thickness of station `i` along (nu, nv): how deep a cut from that side must go to pass through. */
export function extentAlong(shape: BilletShape, i: number, nu: number, nv: number): number {
  const [low, high] = projectRange(shape.section, i, nu, nv);
  return high - low;
}

/**
 * The edge a tilted tool works: a tool tilted by `tiltRad` toward `across(rollRad)` bevels the edge on that side.
 * Untilted, it works no edge in particular (undefined).
 */
export function workedEdge(rollRad: number, tiltRad: number): [number, number] | undefined {
  if (Math.abs(tiltRad) < 1e-6) return undefined;
  const s = Math.sign(tiltRad);
  return [s * Math.cos(rollRad), s * Math.sin(rollRad)];
}

/**
 * The edge a readout measures under a tool: the one the tool's facet closes on. Up to 45 degrees of tilt that is
 * `workedEdge`, the edge toward `across`. Steeper, the tool lies nearer the `across` face than the `up` one, and
 * bevels the edge toward `up` (n = up · cos θ + across · sin θ): a blade turned edge-up (roll 3π/2) under a tool at 75
 * degrees is cut on the same plane as the blade lying flat (roll π) under the tool at -15 degrees. Undefined
 * untilted. A readout only: the tools' limit stays on `workedEdge`.
 */
export function readoutEdge(rollRad: number, tiltRad: number): [number, number] | undefined {
  if (Math.abs(tiltRad) <= Math.PI / 4) return workedEdge(rollRad, tiltRad);
  const s = Math.sign(Math.cos(tiltRad)) || 1;
  return [-s * Math.sin(rollRad), s * Math.cos(rollRad)];
}

/** How far behind the sharpest point an edge is measured (m). */
export const EDGE_DEPTH_M = 0.0005;
const EDGE_DIRECTIONS = 64;

/**
 * The chord of station `i`'s outline `EDGE_DEPTH_M` behind its most extreme point along the unit direction
 * (du, dv), and that point's index. Null when the section is shallower than twice the depth along it.
 */
function chordBehind(section: Float32Array, i: number, du: number, dv: number): { widthM: number; apex: number } | null {
  let high = -Infinity, top = 0, low = Infinity;
  for (let j = 0; j < R; j++) {
    const d = section[at(i, j)]! * du + section[at(i, j) + 1]! * dv;
    if (d > high) { high = d; top = j; }
    low = Math.min(low, d);
  }
  if (high - low < 2 * EDGE_DEPTH_M) return null;
  const c = high - EDGE_DEPTH_M;
  // The chord where the line d = c crosses the convex outline: two crossings.
  const hits: number[] = [];
  for (let j = 0; j < R && hits.length < 4; j++) {
    const a = at(i, j), b = at(i, (j + 1) % R);
    const da = section[a]! * du + section[a + 1]! * dv - c;
    const db = section[b]! * du + section[b + 1]! * dv - c;
    if ((da > 0) !== (db > 0)) {
      const t = da / (da - db);
      hits.push(section[a]! + t * (section[b]! - section[a]!), section[a + 1]! + t * (section[b + 1]! - section[a + 1]!));
    }
  }
  if (hits.length < 4) return null;
  return { widthM: Math.hypot(hits[0]! - hits[2]!, hits[1]! - hits[3]!), apex: top };
}

/**
 * Edge width of station `i`: the narrowest chord of its outline `EDGE_DEPTH_M` behind its most extreme point, over
 * 64 directions. A square corner reads 1 mm, a 20° knife edge about 0.18 mm plus whatever flat is left at the
 * apex. `apex` is the outline point the narrowest chord is measured behind. With `toward` (a unit direction), only
 * edges within 60 degrees of it count: one edge of a double-edged section, not the finer one across from it.
 */
export function edgeWidth(section: Float32Array, i: number, toward?: readonly [number, number]): { widthM: number; apex: number } {
  let best = Infinity, apex = 0;
  for (let k = 0; k < EDGE_DIRECTIONS; k++) {
    const angle = (k / EDGE_DIRECTIONS) * 2 * Math.PI;
    const du = Math.cos(angle), dv = Math.sin(angle);
    if (toward && du * toward[0] + dv * toward[1] < 0.5) continue;
    const chord = chordBehind(section, i, du, dv);
    if (chord && chord.widthM < best) { best = chord.widthM; apex = chord.apex; }
  }
  return { widthM: best, apex };
}

/**
 * How thick the edge toward `dir` (a unit direction, from `workedEdge`) still is: the chord `EDGE_DEPTH_M` behind
 * the outline's extreme point along that one direction. Unlike `edgeWidth`, no other direction can win, so a square
 * corner or the shoulder of a bevel does not hide the work: on a bar being bevelled it falls from the thickness of
 * the edge face to the knife edge. A section shallower than twice the depth reads its whole extent across `dir`.
 * This is a readout; the tools' limit stays on `edgeWidth`.
 */
export function edgeThickness(section: Float32Array, i: number, dir: readonly [number, number]): { widthM: number; apex: number } {
  const chord = chordBehind(section, i, dir[0], dir[1]);
  if (chord) return chord;
  let high = -Infinity, apex = 0;
  for (let j = 0; j < R; j++) {
    const d = section[at(i, j)]! * dir[0] + section[at(i, j) + 1]! * dir[1];
    if (d > high) { high = d; apex = j; }
  }
  const [low, top] = projectRange(section, i, -dir[1], dir[0]);
  return { widthM: top - low, apex };
}

/**
 * Width of the flat that station `i` shows to a plane with outward normal (nu, nv): the length of outline lying on
 * the section's support along that normal, within `tolM`. With the tool's normal this is the bevel facet the tool
 * has cut (0 on a corner it has not touched); with the direction of an edge it is the flat left on that edge.
 */
export function flatWidth(section: Float32Array, i: number, nu: number, nv: number, tolM = 5e-6): number {
  const high = projectRange(section, i, nu, nv)[1];
  let width = 0;
  for (let j = 0; j < R; j++) {
    const a = at(i, j), b = at(i, (j + 1) % R);
    if (high - (section[a]! * nu + section[a + 1]! * nv) > tolM || high - (section[b]! * nu + section[b + 1]! * nv) > tolM) continue;
    width += Math.hypot(section[b]! - section[a]!, section[b + 1]! - section[a + 1]!);
  }
  return width;
}

/** Below this much flat on an edge (m), the bevels on either side of it have met. */
export const MEET_FLAT_M = 0.00005;

/** True when a pass took the flat on the edge toward `dir` at station `i` from more than `MEET_FLAT_M` to within it. */
export function bevelsMeet(before: Float32Array, after: Float32Array, i: number, dir: readonly [number, number]): boolean {
  return flatWidth(before, i, dir[0], dir[1]) > MEET_FLAT_M && flatWidth(after, i, dir[0], dir[1]) <= MEET_FLAT_M;
}

/** A pass of a flat abrasive or cutting face over part of the bar. */
export interface Abrasion {
  /** The band of bar under the tool (m from the tang end). */
  fromM: number;
  toM: number;
  /** Tool face normal (u, v), from `toolNormal`. */
  nu: number;
  nv: number;
  /** Depth taken below the band's high point (m). */
  depthM: number;
  /** The tool cannot make an edge finer than this (m); a station it would take below keeps its outline. 0: no limit. */
  minEdgeM: number;
  /**
   * The edge the tool is working: a unit direction (u, v) toward it, from `workedEdge`. Only that edge is held to
   * `minEdgeM`, so a finer edge elsewhere on the section does not let this one go below the limit. Absent: the
   * station's finest edge.
   */
  edgeDir?: readonly [number, number];
}

export interface AbrasionResult {
  shape: BilletShape;
  /** Identity: every station stays where it was. */
  source: Uint8Array;
  /** Old outline edge for each new edge, or `FRESH_FACET` for the face the tool left (`remove.slots`). */
  slots: Uint8Array;
  removedM3: number;
  /** Stations the tool took material from. */
  touched: number[];
  /** Stations it rode over without biting because their edge is as fine as this tool can make it. */
  limited: number[];
  /** The plane the tool face reached: n · p = limitM in the bar frame. */
  limitM: number;
}

const copyShape = (s: BilletShape): BilletShape => ({
  ds: s.ds.slice(), offset: s.offset.slice(), section: s.section.slice(),
  cutEdges: s.cutEdges?.slice(), trimmed: s.trimmed, trimmedTang: s.trimmedTang, endScale: s.endScale, endBias: s.endBias,
});

/**
 * One pass of a flat tool. Stations under the band are clipped to the plane n · p ≤ L, L being the band's high
 * point less `depthM`. Edges on the plane are marked `FRESH_FACET` in `slots`; the shape's `cutEdges` are left as
 * they were (a bench face shows its finish, not a cut). A station that would lose its last 0.45 mm or drop below
 * the tool's edge limit keeps its outline.
 */
export function abrade(original: BilletShape, pass: Abrasion): AbrasionResult {
  const shape = copyShape(original);
  const source = Uint8Array.from({ length: N }, (_, i) => i);
  const slots = Uint8Array.from({ length: N * R }, (_, k) => k % R);
  const band = stationsIn(shape, pass.fromM, pass.toM);
  const { nu, nv } = pass;
  let high = -Infinity;
  for (const { station } of band) high = Math.max(high, supportOf(shape, station, nu, nv));
  const limitM = high - Math.max(0, pass.depthM);
  const touched: number[] = [], limited: number[] = [];
  if (!Number.isFinite(limitM) || !(pass.depthM > 0)) {
    return { shape, source, slots, removedM3: 0, touched, limited, limitM };
  }

  for (const { station: i } of band) {
    const local = limitM - nu * shape.offset[2 * i]! - nv * shape.offset[2 * i + 1]!;
    const { points, removed } = clipOutline(shape.section, i, nu, nv, local);
    if (!removed) continue;
    const keep = {
      section: shape.section.slice(at(i, 0), at(i + 1, 0)),
      offset: shape.offset.slice(2 * i, 2 * i + 2),
      cutEdges: shape.cutEdges?.slice(i * R, (i + 1) * R),
      endBias: shape.endBias,
    };
    const restore = () => {
      shape.section.set(keep.section, at(i, 0));
      shape.offset.set(keep.offset, 2 * i);
      if (keep.endBias) shape.endBias = keep.endBias;
      else delete shape.endBias;
      if (keep.cutEdges) shape.cutEdges!.set(keep.cutEdges, i * R);
      else if (shape.cutEdges) shape.cutEdges.fill(0, i * R, (i + 1) * R);
      for (let s = 0; s < R; s++) slots[i * R + s] = s;
    };
    const before = pass.minEdgeM > 0 ? edgeWidth(shape.section, i, pass.edgeDir).widthM : Infinity;
    if (!resampleCorners(shape, i, points, slots)) {
      restore();
      limited.push(i);
      continue;
    }
    recentre(shape.section, i, shape.offset);
    if (i === N - 1 && shape.endScale !== undefined) {
      // The taper converges on the same point: move its bias against the centroid's shift, as cut.ts does.
      const [bu, bv] = keep.endBias ?? [0, 0];
      shape.endBias = [bu + keep.offset[0]! - shape.offset[2 * i]!, bv + keep.offset[1]! - shape.offset[2 * i + 1]!];
    }
    if (minWidth(shape.section, at(i, 0)) < 0.00045 || sectionArea(shape.section, i) <= 1e-6) {
      restore();
      limited.push(i);
      continue;
    }
    if (pass.minEdgeM > 0) {
      const after = edgeWidth(shape.section, i, pass.edgeDir).widthM;
      if (after < pass.minEdgeM && after < before - 1e-9) {
        restore();
        limited.push(i);
        continue;
      }
    }
    // The face the tool left is shown by its finish, not as a cut.
    for (let s = 0; s < R; s++) {
      if (slots[i * R + s] === FRESH_FACET) shape.cutEdges![i * R + s] = 0;
    }
    touched.push(i);
  }
  // A bar with no cut faces at all keeps `cutEdges` absent, as before the pass.
  if (!original.cutEdges && shape.cutEdges && shape.cutEdges.every((e) => e === 0)) delete shape.cutEdges;
  return { shape, source, slots, removedM3: Math.max(0, volumeM3(original) - volumeM3(shape)), touched, limited, limitM };
}

export interface Severance {
  shape: BilletShape;
  /** Old station each new station came from (`remove.source`); edges keep their slots. */
  source: Uint8Array;
  removedM3: number;
  keptM: number;
}

/**
 * Cuts the bar through at `atM` and keeps one side, resampled over all N stations: the longest kept spans are
 * split, and each child keeps its parent's section. The kept volume is exact: a slab the cut passes through is
 * shortened, not interpolated. Keeping the tang side drops a taper at the tip and marks the new tip face trimmed;
 * keeping the tip side marks the new tang face (`trimmedTang`).
 */
export function sever(original: BilletShape, atM: number, keep: 'tang' | 'tip'): Severance | { blocked: string } {
  const total = lengthM(original);
  if (!Number.isFinite(atM) || atM <= 0 || atM >= total) return { blocked: 'Move the saw onto the bar' };
  const [from, to] = keep === 'tang' ? [0, atM] : [atM, total];
  // A cut inside a taper would need a partial frustum; refuse it so the kept volume stays exact.
  if (original.endScale !== undefined && atM > total - original.ds[N - 1]! + 1e-9) return { blocked: 'Saw clear of the taper' };
  const spans: { i: number; len: number }[] = [];
  let start = 0;
  for (let i = 0; i < N; i++) {
    const end = start + original.ds[i]!;
    const len = Math.min(end, to) - Math.max(start, from);
    if (len > 1e-9) spans.push({ i, len });
    start = end;
  }
  // A taper is one frustum; keeping it whole keeps its volume exact.
  const keepsTaper = keep === 'tip' && original.endScale !== undefined && spans.at(-1)?.i === N - 1
    && Math.abs(spans.at(-1)!.len - original.ds[N - 1]!) < 1e-9;
  const count = spans.map(() => 1);
  for (let n = count.length; n < N; n++) {
    let longest = -1;
    for (let k = 0; k < spans.length; k++) {
      if (keepsTaper && k === spans.length - 1) continue;
      if (longest < 0 || spans[k]!.len / count[k]! > spans[longest]!.len / count[longest]!) longest = k;
    }
    if (longest < 0) return { blocked: 'Too little left to keep' };
    count[longest]!++;
  }
  const shape: BilletShape = {
    ds: new Float32Array(N), offset: new Float32Array(N * 2), section: new Float32Array(N * R * 2),
    cutEdges: original.cutEdges ? new Uint8Array(N * R) : undefined,
    trimmed: keep === 'tang' ? true : original.trimmed,
    trimmedTang: keep === 'tip' ? true : original.trimmedTang,
    endScale: keepsTaper ? original.endScale : undefined,
    endBias: keepsTaper ? original.endBias : undefined,
  };
  if (shape.cutEdges === undefined) delete shape.cutEdges;
  if (shape.endScale === undefined) { delete shape.endScale; delete shape.endBias; }
  if (shape.trimmed === undefined) delete shape.trimmed;
  if (shape.trimmedTang === undefined) delete shape.trimmedTang;
  const source = new Uint8Array(N);
  let dst = 0;
  spans.forEach(({ i, len }, k) => {
    for (let part = 0; part < count[k]!; part++, dst++) {
      source[dst] = i;
      shape.ds[dst] = len / count[k]!;
      shape.offset.set(original.offset.subarray(i * 2, i * 2 + 2), dst * 2);
      shape.section.set(original.section.subarray(at(i, 0), at(i + 1, 0)), at(dst, 0));
      if (original.cutEdges) shape.cutEdges!.set(original.cutEdges.subarray(i * R, (i + 1) * R), dst * R);
    }
  });
  return { shape, source, removedM3: Math.max(0, volumeM3(original) - volumeM3(shape)), keptM: to - from };
}
