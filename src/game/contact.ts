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
/** A blow deforms the bar only where it is this close to its support (m)... */
export const STRIKE_CONTACT_M = 0.001;
/**
 * ...or where it is carried across a hollow no deeper than this (m): a hot bar dented on its underside is driven
 * back down and still forged, as before M1. M2 replaces this with the bar shifting down over its span.
 */
export const BRIDGE_GAP_M = 0.01;
/**
 * How far from the blow the bar may rest and still carry it across such a hollow (m), on each side. About a face
 * width (38 mm): the hammer's own face spans from support to support, so the blow drives the section down rather
 * than bending the bar. Farther than that, a full blow over a centimetre of air bends a hot bar, which is M3.
 */
export const BRIDGE_SPAN_M = 0.04;

/**
 * How a blow at station `at` is carried:
 * - `touching`: the section rests on the anvil;
 * - `bridged`: across a shallow hollow, resting close by on both sides;
 * - `overhung`: past the last rest toward the free end, hovering a little (a dent turned down), close to the
 *   rest and not lifted by the tilt;
 * - `spanning`: a shallow gap, but the rests are too far away to carry the blow;
 * - `lifted`: off the anvil (deeper gap, over a hole, held up by the tongs or the tilt);
 * - `none`: nothing under the whole bar.
 */
export type StrikeSupport = 'touching' | 'bridged' | 'overhung' | 'spanning' | 'lifted' | 'none';

const mids = new Float64Array(N);

export function strikeSupport(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  contact: Readonly<BarContact>,
  at: number,
): StrikeSupport {
  const gap = contact.clearanceM[at]!;
  // The gap first: a bar resting on nothing but this station is still resting.
  if (gap <= STRIKE_CONTACT_M) return 'touching';
  if (contact.floating) return 'none';
  // Over a hole, too, the bar is lifted: nothing is under the blow.
  if (!(gap <= BRIDGE_GAP_M)) return 'lifted';
  slabSpans(shape, grip, near, far);
  for (let i = 0; i < N; i++) mids[i] = (near[i]! + far[i]!) / 2;
  // Nearest rest toward the tongs, and toward the free end (metres along the bar).
  let held = Infinity, free = Infinity;
  for (let i = 0; i < N; i++) {
    if (!(contact.contact01[i]! > 0)) continue;
    const d = mids[i]! - mids[at]!;
    if (d < 0) held = Math.min(held, -d);
    else if (d > 0) free = Math.min(free, d);
  }
  if (held === Infinity && free === Infinity) return 'lifted';
  if (free < Infinity && held < Infinity) return held <= BRIDGE_SPAN_M && free <= BRIDGE_SPAN_M ? 'bridged' : 'spanning';
  // Resting only toward the free end: the tongs hold this part up.
  if (held === Infinity) return 'lifted';
  // Resting only toward the tongs. Tilted free end up, the tilt alone lifts it this far.
  if (-held * Math.sin(pose.tiltRad) > STRIKE_CONTACT_M) return 'lifted';
  return held <= BRIDGE_SPAN_M ? 'overhung' : 'spanning';
}

/** True where a blow moves metal. */
export const strikeMovesMetal = (support: StrikeSupport): boolean =>
  support === 'touching' || support === 'bridged' || support === 'overhung';

const KIND: Record<SupportKind, number> = Object.fromEntries(SUPPORT_KINDS.map((k, i) => [k, i])) as Record<SupportKind, number>;
export const supportKind = (index: number): SupportKind => SUPPORT_KINDS[index] ?? 'none';

// ---------------------------------------------------------------- surfaces

export interface SurfacePoint {
  /** Height of the anvil's top here (m); -Infinity over nothing. */
  y: number;
  /** The surface, or the hole, here. */
  kind: number;
}

/** The horn's section at x, written to `hornHere` (no allocation: this runs for every outline point). */
const hornHere = { axisY: 0, radius: 0 };
function hornAt(anvil: AnvilGeometry, x: number): typeof hornHere | null {
  const h = anvil.horn;
  // Samples run from the base (largest x) toward the tip (x decreasing).
  if (h.length < 2 || x > h[0]!.x || x < h[h.length - 1]!.x) return null;
  for (let i = 1; i < h.length; i++) {
    const a = h[i - 1]!, b = h[i]!;
    if (x >= b.x) {
      const t = a.x === b.x ? 0 : (a.x - x) / (a.x - b.x);
      hornHere.axisY = a.axisY + (b.axisY - a.axisY) * t;
      hornHere.radius = a.radius + (b.radius - a.radius) * t;
      return hornHere;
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

/** Points across a round surface checked besides its ends, so a flat side cannot sink into the curve between them. */
const ROUND_STEPS = [0.2, 0.4, 0.6, 0.8] as const;

/**
 * Anvil z values at x where the top changes form (flat to round, round to nothing, hole edges, the horn's crown),
 * and points across the round parts.
 */
function breakpoints(anvil: AnvilGeometry, x: number, out: number[]): number[] {
  out.length = 0;
  const { face, step, hardy, pritchel } = anvil;
  if (x >= face.x0 && x <= face.x1) {
    const flat = face.halfWidth - face.edgeRadius;
    out.push(-face.halfWidth, -flat, flat, face.halfWidth);
    for (const t of ROUND_STEPS) out.push(-flat - t * face.edgeRadius, flat + t * face.edgeRadius);
    if (Math.abs(x - hardy.x) < hardy.halfSize) out.push(-hardy.halfSize, hardy.halfSize);
    const dx = x - pritchel.x;
    if (Math.abs(dx) < pritchel.radius) {
      const c = Math.sqrt(pritchel.radius * pritchel.radius - dx * dx);
      out.push(-c, c);
    }
  }
  if (x >= step.x0 && x < step.x1) out.push(-step.halfWidth, step.halfWidth);
  const horn = hornAt(anvil, x);
  if (horn) {
    out.push(-horn.radius, 0, horn.radius);
    for (const t of ROUND_STEPS) out.push(-t * horn.radius, t * horn.radius);
  }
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
/** Positions along a slab checked this call: the SAMPLES regular ones first. */
const along: number[] = [];

/** Anvil x values where a surface starts or ends. */
const edgesOf = new WeakMap<AnvilGeometry, number[]>();
function edgesAlong(anvil: AnvilGeometry): number[] {
  let out = edgesOf.get(anvil);
  if (!out) {
    const { face, step, horn, hardy, pritchel } = anvil;
    out = [face.x0, face.x1, step.x0, step.x1, hardy.x - hardy.halfSize, hardy.x + hardy.halfSize,
      pritchel.x - pritchel.radius, pritchel.x + pritchel.radius];
    if (horn.length) out.push(horn[0]!.x, horn[horn.length - 1]!.x);
    edgesOf.set(anvil, out);
  }
  return out;
}
const lo = new Float64Array(N * SAMPLES);
const hi = new Float64Array(N * SAMPLES);
const hole = new Uint8Array(N);

type Visit = (station: number, sample: number, x: number, z: number, rise: number, lateral: number) => void;

/** Visits every point of station `i` that can touch: the slab's ends and middle (samples 0..SAMPLES−1), and where
 * it crosses the end of a surface; at each, the outline's points and its underside over each surface breakpoint. */
function visitStation(i: number, pose: Readonly<BarPose>, anvil: AnvilGeometry, cos: number, sin: number, visit: Visit) {
  const sec = sections[i]!;
  // A tilted underside can dip over a corner between the regular samples, hence the crossings.
  along.length = 0;
  for (let k = 0; k < SAMPLES; k++) along.push(near[i]! + (far[i]! - near[i]!) * (k / (SAMPLES - 1)));
  for (const edge of edgesAlong(anvil)) {
    const a = (edge - pose.x - sec.minV * sin) / cos;
    if (a - 1e-6 > near[i]! && a - 1e-6 < far[i]!) along.push(a - 1e-6);
    if (a + 1e-6 > near[i]! && a + 1e-6 < far[i]!) along.push(a + 1e-6);
  }
  for (let k = 0; k < along.length; k++) {
    const a = along[k]!;
    // A crossing sample counts toward the share in the nearest regular slot.
    const slot = k < SAMPLES ? k : Math.round(((a - near[i]!) / (far[i]! - near[i]!)) * (SAMPLES - 1));
    for (let j = 0; j < R; j++) {
      const v = sec.vertical[j]!;
      visit(i, slot, pose.x + a * cos + v * sin, pose.z + sec.lateral[j]!, -a * sin + v * cos, sec.lateral[j]!);
    }
    const xMid = pose.x + a * cos + sec.minV * sin;
    for (const zb of breakpoints(anvil, xMid, breaks)) {
      const lateral = zb - pose.z;
      if (lateral <= sec.minLat || lateral >= sec.maxLat) continue;
      const v = boundaryAt(sec, lateral, -1);
      if (Number.isNaN(v)) continue;
      visit(i, slot, pose.x + a * cos + v * sin, zb, -a * sin + v * cos, lateral);
    }
  }
}

function eachPoint(pose: Readonly<BarPose>, anvil: AnvilGeometry, visit: Visit) {
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  for (let i = 0; i < N; i++) visitStation(i, pose, anvil, cos, sin, visit);
}

/** The highest the anvil's top reaches for x in [x0, x1] (m); −Infinity where there is nothing. */
function topWithin(anvil: AnvilGeometry, x0: number, x1: number): number {
  let top = -Infinity;
  const { face, step, horn } = anvil;
  // The face's rounded edges and holes are all below its plane.
  if (x1 >= face.x0 && x0 <= face.x1) top = 0;
  if (x1 >= step.x0 && x0 < step.x1) top = Math.max(top, step.topY);
  // The horn's crown is piecewise linear in x: its highest point is at a sample or at an end of the range.
  for (const h of horn) if (h.x >= x0 && h.x <= x1) top = Math.max(top, h.axisY + h.radius);
  for (const x of [x0, x1]) {
    const h = hornAt(anvil, x);
    if (h) top = Math.max(top, h.axisY + h.radius);
  }
  return top;
}

const bound = new Float64Array(N);
const order = Array.from({ length: N }, (_, i) => i);

/**
 * The height of the tong axis at the held end where the bar rests (m), for the sections and spans in scratch:
 * the lowest at which nothing is inside the anvil; with nothing under the bar, the face plane.
 *
 * Branch and bound: each station's points need at most (highest top under it − lowest rise of it), so stations
 * are visited in falling order of that bound and the rest skipped once it cannot beat what is already needed.
 * The answer is exactly that of visiting them all.
 */
function restOn(pose: Readonly<BarPose>, anvil: AnvilGeometry): number {
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  for (let i = 0; i < N; i++) {
    const sec = sections[i]!;
    // Within reach cos > 0: X and rise are monotonic in a and in v over the slab and the outline.
    const xs = [near[i]! * cos, far[i]! * cos];
    const vs = [sec.minV * sin, sec.maxV * sin];
    const x0 = pose.x + Math.min(...xs) + Math.min(...vs), x1 = pose.x + Math.max(...xs) + Math.max(...vs);
    const lowestRise = -(sin > 0 ? far[i]! : near[i]!) * sin + sec.minV * cos;
    bound[i] = topWithin(anvil, x0, x1) - lowestRise;
  }
  order.sort((p, q) => bound[q]! - bound[p]!);
  let need = -Infinity;
  let plane = -Infinity;
  const visit: Visit = (_i, _k, x, z, rise) => {
    if (-rise > plane) plane = -rise;
    const y = surfaceAt(anvil, x, z, surface).y;
    if (y - rise > need) need = y - rise;
  };
  for (const i of order) {
    // Stations are only skipped once something is under the bar, so `plane` is complete whenever it is used.
    if (need > -Infinity && bound[i]! <= need) break;
    visitStation(i, pose, anvil, cos, sin, visit);
  }
  return need === -Infinity ? plane : need;
}

/** Where the bar rests in `pose`: `solveContact(...).heldY` without the rest of the contact. */
export function restHeight(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  rollRad: number,
  anvil: AnvilGeometry,
): number {
  slabSpans(shape, grip, near, far);
  for (let i = 0; i < N; i++) rollStation(shape, i, rollRad, grip, sections[i]!);
  return restOn(pose, anvil);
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
  const heldY = restOn(pose, anvil);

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
    // Resting on the face with its edge under the bar: the support ends within the bar's width.
    if (support[i] === KIND.face) {
      const flat = anvil.face.halfWidth - anvil.face.edgeRadius;
      if (pose.z + sec.maxLat > flat) support[i] = KIND.nearEdge;
      else if (pose.z + sec.minLat < -flat) support[i] = KIND.farEdge;
    }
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
