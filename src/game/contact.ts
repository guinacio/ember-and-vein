/**
 * Contact between the bar and the anvil (M1): where the bar rests for a requested pose, and what supports each
 * station. Pure: no three.js and no forge (the layer rules), so the shape's arrays are read directly.
 *
 * Frames are those of `contracts/handling.ts`. Inside the tongs' roll the bar's section point (u, v) of a
 * station lies at
 *   vertical = v cos r − f·u sin r,  lateral = v sin r + f·u cos r
 * where f = −1 for the tip grip (the bar is turned end for end). A point `a` metres from the held end, at
 * `vertical`, is at anvil
 *   X = x + a cos t + vertical sin t,  Y = heldY − a sin t + vertical cos t,  Z = z + lateral.
 * `core/billetRig.ts` builds the same transform, and a test checks the two agree.
 */
import type { AnvilGeometry } from '../contracts/anvil';
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import { SUPPORT_KINDS, type BarContact, type BarPose, type SupportKind } from '../contracts/handling';
import type { Grip } from '../contracts/workpiece';

const N = BILLET.stations;
const R = BILLET.radial;

/** A station touches when it is within this of the surface (m). */
export const CONTACT_TOL_M = 0.0005;
/** A blow deforms the bar only where it is this close to its support (m). */
export const STRIKE_CONTACT_M = 0.001;

const KIND: Record<SupportKind, number> = Object.fromEntries(SUPPORT_KINDS.map((k, i) => [k, i])) as Record<SupportKind, number>;
export const supportKind = (index: number): SupportKind => SUPPORT_KINDS[index] ?? 'none';

// ---------------------------------------------------------------- surfaces

export interface SurfacePoint {
  /** Height of the anvil's top here (m); -Infinity over nothing. */
  y: number;
  /** The surface, or the hole, here. */
  kind: number;
}

function hornAt(anvil: AnvilGeometry, x: number): { axisY: number; radius: number } | null {
  const h = anvil.horn;
  // Samples run from the base (largest x) toward the tip (x decreasing).
  if (h.length < 2 || x > h[0]!.x || x < h[h.length - 1]!.x) return null;
  for (let i = 1; i < h.length; i++) {
    const a = h[i - 1]!, b = h[i]!;
    if (x >= b.x) {
      const t = a.x === b.x ? 0 : (a.x - x) / (a.x - b.x);
      return { axisY: a.axisY + (b.axisY - a.axisY) * t, radius: a.radius + (b.radius - a.radius) * t };
    }
  }
  return null;
}

/** The anvil's top at anvil (x, z). Where surfaces overlap the higher wins. */
export function surfaceAt(anvil: AnvilGeometry, x: number, z: number, out: SurfacePoint = { y: -Infinity, kind: 0 }): SurfacePoint {
  let y = -Infinity;
  let kind = KIND.none;
  let hole = KIND.none;
  const { face, step, hardy, pritchel } = anvil;
  const across = Math.abs(z);
  if (x >= face.x0 && x <= face.x1) {
    const inHardy = Math.abs(x - hardy.x) < hardy.halfSize && across < hardy.halfSize;
    const dx = x - pritchel.x;
    const inPritchel = dx * dx + z * z < pritchel.radius * pritchel.radius;
    if (inHardy) hole = KIND.hardy;
    else if (inPritchel) hole = KIND.pritchel;
    else {
      const flat = face.halfWidth - face.edgeRadius;
      if (across <= flat) {
        y = 0;
        kind = KIND.face;
      } else if (across <= face.halfWidth) {
        const d = across - flat;
        y = Math.sqrt(Math.max(0, face.edgeRadius * face.edgeRadius - d * d)) - face.edgeRadius;
        kind = z > 0 ? KIND.nearEdge : KIND.farEdge;
      }
    }
  }
  if (x >= step.x0 && x < step.x1 && across <= step.halfWidth && step.topY > y) {
    y = step.topY;
    kind = KIND.step;
  }
  const horn = hornAt(anvil, x);
  if (horn && across <= horn.radius) {
    const top = horn.axisY + Math.sqrt(horn.radius * horn.radius - z * z);
    if (top > y) {
      y = top;
      kind = KIND.horn;
    }
  }
  out.y = y;
  out.kind = y > -Infinity ? kind : hole;
  return out;
}

/** Anvil z values at x where the top changes form: flat to round, round to nothing, hole edges, horn crown. */
function breakpoints(anvil: AnvilGeometry, x: number, out: number[]): number[] {
  out.length = 0;
  const { face, step, hardy, pritchel } = anvil;
  if (x >= face.x0 && x <= face.x1) {
    const flat = face.halfWidth - face.edgeRadius;
    out.push(-face.halfWidth, -flat, flat, face.halfWidth);
    if (Math.abs(x - hardy.x) < hardy.halfSize) out.push(-hardy.halfSize, hardy.halfSize);
    const dx = x - pritchel.x;
    if (Math.abs(dx) < pritchel.radius) {
      const c = Math.sqrt(pritchel.radius * pritchel.radius - dx * dx);
      out.push(-c, c);
    }
  }
  if (x >= step.x0 && x < step.x1) out.push(-step.halfWidth, step.halfWidth);
  const horn = hornAt(anvil, x);
  if (horn) out.push(-horn.radius, 0, horn.radius);
  return out;
}

// ---------------------------------------------------------------- the bar

/** A station's outline in the tongs' roll: vertical and lateral per point, metres from the tong axis. */
export interface RolledSection {
  vertical: Float64Array;
  lateral: Float64Array;
  minV: number;
  maxV: number;
  minLat: number;
  maxLat: number;
}

export const newRolledSection = (): RolledSection =>
  ({ vertical: new Float64Array(R), lateral: new Float64Array(R), minV: 0, maxV: 0, minLat: 0, maxLat: 0 });

/** Rolls station `i`'s outline (with its offset from the tong axis) by `rollRad`, for the held end `grip.end`. */
export function rollStation(shape: Readonly<BilletShape>, i: number, rollRad: number, grip: Readonly<Grip>, out: RolledSection): RolledSection {
  const c = Math.cos(rollRad), s = Math.sin(rollRad);
  const f = grip.end === 'tip' ? -1 : 1;
  const ou = shape.offset[2 * i]!, ov = shape.offset[2 * i + 1]!;
  out.minV = out.minLat = Infinity;
  out.maxV = out.maxLat = -Infinity;
  for (let j = 0; j < R; j++) {
    const k = (i * R + j) * 2;
    const u = shape.section[k]! + ou, v = shape.section[k + 1]! + ov;
    const vert = v * c - f * u * s;
    const lat = v * s + f * u * c;
    out.vertical[j] = vert;
    out.lateral[j] = lat;
    if (vert < out.minV) out.minV = vert;
    if (vert > out.maxV) out.maxV = vert;
    if (lat < out.minLat) out.minLat = lat;
    if (lat > out.maxLat) out.maxLat = lat;
  }
  return out;
}

/** Lowest (`side` -1) or highest (+1) point of a rolled outline at `lateral`; NaN outside it. */
export function boundaryAt(section: RolledSection, lateral: number, side: -1 | 1): number {
  let best = NaN;
  for (let j = 0; j < R; j++) {
    const k = (j + 1) % R;
    const la = section.lateral[j]!, lb = section.lateral[k]!;
    if ((lateral < la && lateral < lb) || (lateral > la && lateral > lb)) continue;
    const t = la === lb ? 0 : (lateral - la) / (lb - la);
    const v = la === lb
      ? (side < 0 ? Math.min(section.vertical[j]!, section.vertical[k]!) : Math.max(section.vertical[j]!, section.vertical[k]!))
      : section.vertical[j]! + (section.vertical[k]! - section.vertical[j]!) * t;
    if (Number.isNaN(best) || (side < 0 ? v < best : v > best)) best = v;
  }
  return best;
}

/** Distance of each station's slab ends from the held end, ordered (near, far). Returns the bar length. */
export function slabSpans(shape: Readonly<BilletShape>, grip: Readonly<Grip>, near: Float64Array, far: Float64Array): number {
  let length = 0;
  for (let i = 0; i < N; i++) length += shape.ds[i]!;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const s1 = s + shape.ds[i]!;
    if (grip.end === 'tang') {
      near[i] = s;
      far[i] = s1;
    } else {
      near[i] = length - s1;
      far[i] = length - s;
    }
    s = s1;
  }
  return length;
}

// ---------------------------------------------------------------- the solver

export const newContact = (): BarContact => ({
  heldY: 0,
  floating: true,
  overhangM: 0,
  clearanceM: new Float32Array(N),
  contact01: new Float32Array(N),
  support: new Uint8Array(N),
  surfaceY: new Float32Array(N),
  spanM: new Float32Array(N),
  bottomY: new Float32Array(N),
});

// Scratch, reused across calls (the game runs on one thread).
const sections = Array.from({ length: N }, newRolledSection);
const near = new Float64Array(N);
const far = new Float64Array(N);
const touchAt = new Float64Array(N);
const breaks: number[] = [];
const surface: SurfacePoint = { y: -Infinity, kind: 0 };
const SAMPLES = 3;
const lo = new Float64Array(N * SAMPLES);
const hi = new Float64Array(N * SAMPLES);
const hole = new Uint8Array(N);

/** Visits every point of the bar that can touch: per station, slab ends and middle; outline points and the
 * outline's underside over each surface breakpoint. */
function eachPoint(
  pose: Readonly<BarPose>,
  anvil: AnvilGeometry,
  visit: (station: number, sample: number, x: number, z: number, rise: number, lateral: number) => void,
) {
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  for (let i = 0; i < N; i++) {
    const sec = sections[i]!;
    for (let k = 0; k < SAMPLES; k++) {
      const a = near[i]! + (far[i]! - near[i]!) * (k / (SAMPLES - 1));
      for (let j = 0; j < R; j++) {
        const v = sec.vertical[j]!;
        visit(i, k, pose.x + a * cos + v * sin, pose.z + sec.lateral[j]!, -a * sin + v * cos, sec.lateral[j]!);
      }
      const xMid = pose.x + a * cos + sec.minV * sin;
      for (const zb of breakpoints(anvil, xMid, breaks)) {
        const lateral = zb - pose.z;
        if (lateral <= sec.minLat || lateral >= sec.maxLat) continue;
        const v = boundaryAt(sec, lateral, -1);
        if (Number.isNaN(v)) continue;
        visit(i, k, pose.x + a * cos + v * sin, zb, -a * sin + v * cos, lateral);
      }
    }
  }
}

/**
 * Rests the bar on the anvil in `pose` and reports the contact. The bar sits as low as it can without any point
 * inside a surface; with nothing under it at all the tongs hold it level with the face plane.
 */
export function solveContact(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  rollRad: number,
  anvil: AnvilGeometry,
  out: BarContact = newContact(),
): BarContact {
  const length = slabSpans(shape, grip, near, far);
  for (let i = 0; i < N; i++) rollStation(shape, i, rollRad, grip, sections[i]!);

  // The lowest height at which nothing is inside the anvil; and the face plane, for a bar over nothing.
  let need = -Infinity;
  let plane = -Infinity;
  eachPoint(pose, anvil, (_i, _k, x, z, rise) => {
    if (-rise > plane) plane = -rise;
    const y = surfaceAt(anvil, x, z, surface).y;
    if (y - rise > need) need = y - rise;
  });
  const floating = need === -Infinity;
  const heldY = floating ? plane : need;

  const { clearanceM, contact01, support, surfaceY, spanM, bottomY } = out;
  clearanceM.fill(Infinity);
  contact01.fill(0);
  support.fill(KIND.none);
  surfaceY.fill(NaN);
  // Per station and sample: the touching lateral range, for the share across.
  lo.fill(Infinity);
  hi.fill(-Infinity);
  hole.fill(0);
  eachPoint(pose, anvil, (i, k, x, z, rise, lateral) => {
    const s = surfaceAt(anvil, x, z, surface);
    if (s.y === -Infinity) {
      if (s.kind !== KIND.none) hole[i] = s.kind;
      return;
    }
    const gap = Math.max(0, heldY + rise - s.y);
    if (gap < clearanceM[i]!) {
      clearanceM[i] = gap;
      support[i] = s.kind;
      surfaceY[i] = s.y;
    }
    if (gap <= CONTACT_TOL_M) {
      const n = i * SAMPLES + k;
      if (lateral < lo[n]!) lo[n] = lateral;
      if (lateral > hi[n]!) hi[n] = lateral;
    }
  });

  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  let touching = 0;
  let farthest = -Infinity;
  for (let i = 0; i < N; i++) {
    const sec = sections[i]!;
    const width = Math.max(1e-6, sec.maxLat - sec.minLat);
    let share = 0;
    for (let k = 0; k < SAMPLES; k++) {
      const n = i * SAMPLES + k;
      // A line contact still carries the bar: count it as a millimetre.
      if (hi[n]! >= lo[n]!) share += Math.min(1, Math.max(hi[n]! - lo[n]!, 0.001) / width);
    }
    contact01[i] = share / SAMPLES;
    if (contact01[i]! > 0) {
      touchAt[touching++] = (near[i]! + far[i]!) / 2;
      if (far[i]! > farthest) farthest = far[i]!;
    } else if (support[i] === KIND.none && hole[i] !== 0) support[i] = hole[i]!;
    const mid = (near[i]! + far[i]!) / 2;
    bottomY[i] = heldY - mid * sin + sec.minV * cos;
  }
  for (let i = 0; i < N; i++) {
    const mid = (near[i]! + far[i]!) / 2;
    let best = Infinity;
    for (let n = 0; n < touching; n++) best = Math.min(best, Math.abs(touchAt[n]! - mid));
    spanM[i] = contact01[i]! > 0 ? 0 : best;
  }
  out.heldY = heldY;
  out.floating = touching === 0;
  out.overhangM = touching === 0 ? length : Math.max(0, length - farthest);
  return out;
}

/**
 * The anvil's top across the bar at station `i`, for the HUD cross-section: packed (x, y) in the section's screen
 * frame (x across, + toward the smith; y down; metres from the tong axis), runs separated by a NaN pair. The
 * height is divided by cos(tilt) so it meets the outline exactly where the bar touches.
 */
export function surfaceAcross(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  rollRad: number,
  anvil: AnvilGeometry,
  contact: Readonly<BarContact>,
  i: number,
  marginM = 0.02,
  steps = 48,
): number[] {
  slabSpans(shape, grip, near, far);
  const sec = rollStation(shape, i, rollRad, grip, newRolledSection());
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  const a = (near[i]! + far[i]!) / 2;
  const x = pose.x + a * cos + sec.minV * sin;
  const axisY = contact.heldY - a * sin;
  const from = sec.minLat - marginM, to = sec.maxLat + marginM;
  const lats: number[] = [];
  for (let n = 0; n <= steps; n++) lats.push(from + (to - from) * (n / steps));
  for (const zb of breakpoints(anvil, x, [])) {
    const l = zb - pose.z;
    // Both sides of a step in the profile, so its wall is drawn upright.
    if (l > from && l < to) lats.push(l - 1e-6, l, l + 1e-6);
  }
  lats.sort((p, q) => p - q);
  const points: number[] = [];
  let open = false;
  for (const l of lats) {
    const y = surfaceAt(anvil, x, pose.z + l, surface).y;
    if (y === -Infinity) {
      if (open) points.push(NaN, NaN);
      open = false;
      continue;
    }
    points.push(l, -(y - axisY) / cos);
    open = true;
  }
  if (!open && points.length >= 2) points.splice(points.length - 2, 2);
  return points;
}

/**
 * The range across the bar (section frame: metres from the tong axis, + toward the smith) where station `i`
 * touches at its middle, or null where it does not touch.
 */
export function patchAcross(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  rollRad: number,
  anvil: AnvilGeometry,
  contact: Readonly<BarContact>,
  i: number,
): [number, number] | null {
  slabSpans(shape, grip, near, far);
  const sec = rollStation(shape, i, rollRad, grip, newRolledSection());
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  const a = (near[i]! + far[i]!) / 2;
  let lo = Infinity, hi = -Infinity;
  const check = (vertical: number, lateral: number) => {
    const y = surfaceAt(anvil, pose.x + a * cos + vertical * sin, pose.z + lateral, surface).y;
    if (y === -Infinity || contact.heldY - a * sin + vertical * cos - y > CONTACT_TOL_M) return;
    lo = Math.min(lo, lateral);
    hi = Math.max(hi, lateral);
  };
  for (let j = 0; j < R; j++) check(sec.vertical[j]!, sec.lateral[j]!);
  for (const zb of breakpoints(anvil, pose.x + a * cos + sec.minV * sin, [])) {
    const lateral = zb - pose.z;
    if (lateral <= sec.minLat || lateral >= sec.maxLat) continue;
    const v = boundaryAt(sec, lateral, -1);
    if (!Number.isNaN(v)) check(v, lateral);
  }
  return hi >= lo ? [lo, hi] : null;
}

/** The anvil's top under each station relative to its tong axis (the side profile's frame); NaN over nothing. */
export function surfaceUnder(shape: Readonly<BilletShape>, grip: Readonly<Grip>, pose: Readonly<BarPose>, contact: Readonly<BarContact>): number[] {
  slabSpans(shape, grip, near, far);
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  const out: number[] = [];
  for (let i = 0; i < N; i++) {
    const axisY = contact.heldY - ((near[i]! + far[i]!) / 2) * sin;
    const y = contact.surfaceY[i]!;
    out.push(Number.isNaN(y) ? NaN : (y - axisY) / cos);
  }
  return out;
}

/**
 * A point on the bar in the anvil frame: `atM` metres from the tang, `lateral` metres across from the tong axis
 * (+ toward the smith), on its top (`side` +1) or underside (−1). Null off the outline.
 */
export function pointOnBar(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  rollRad: number,
  heldY: number,
  atM: number,
  lateral: number,
  side: -1 | 1 = 1,
): { x: number; y: number; z: number } | null {
  const length = slabSpans(shape, grip, near, far);
  let s = 0, i = N - 1;
  for (let n = 0; n < N; n++) {
    s += shape.ds[n]!;
    if (atM <= s) {
      i = n;
      break;
    }
  }
  const sec = rollStation(shape, i, rollRad, grip, newRolledSection());
  const v = boundaryAt(sec, lateral, side);
  if (Number.isNaN(v)) return null;
  const a = grip.end === 'tang' ? atM : length - atM;
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  return { x: pose.x + a * cos + v * sin, y: heldY - a * sin + v * cos, z: pose.z + lateral };
}
