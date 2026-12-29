/**
 * How far the drawn rock stands out from the true one (docs/02 §6.1). The core reckons with flat-sided blocks. Nobody ever
 * saw such a wall, so each face is drawn with a depth, a lean and a broken surface of its own, joints wander, and the old
 * drift is rounded where its walls meet the roof. Nothing here is asked by any rule: it follows from the place alone, so
 * the same rock always looks the same, however it was laid bare.
 */
import { LINING_ENDS_X } from '../contracts/site';
import type { PlaneKind, Vec3 } from '../contracts/rock';
import type { Box } from './hill';
import { chance, clamp01 } from './vec';

const N = 32;
const LATTICE = Float32Array.from({ length: N ** 3 }, (_, i) => chance(i, 41));
/** Smooth noise, 0..1, that comes round again after 32 cells. */
export function noise(x: number, y: number, z: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(x - x0), v = ease(y - y0), w = ease(z - z0), m = N - 1;
  const xa = x0 & m, xb = (x0 + 1) & m, ya = (y0 & m) * N, yb = ((y0 + 1) & m) * N, za = (z0 & m) * N * N, zb = ((z0 + 1) & m) * N * N;
  const row = (at: number) => LATTICE[at + xa]! + (LATTICE[at + xb]! - LATTICE[at + xa]!) * u;
  const near = row(ya + za) + (row(yb + za) - row(ya + za)) * v, far = row(ya + zb) + (row(yb + zb) - row(ya + zb)) * v;
  return near + (far - near) * w;
}

/** Metres a face can stand out: `step` as a whole, for the share `loners` of all blocks, `broad` in swells the length of an arm, `rough` in lumps the size of a fist. */
interface Rough { step: number; loners: number; broad: number; rough: number }
const ROUGH: Readonly<Record<PlaneKind, Rough>> = {
  // What the old miners hewed: hollows and ridges that run on from block to block, and here and there one too stubborn for them.
  cut: { step: 0.06, loners: 0.34, broad: 0.065, rough: 0.035 },
  broken: { step: 0.02, loners: 1, broad: 0.045, rough: 0.045 },
  // Cracks the rock made itself are smoother, but none is flat.
  bed: { step: 0.02, loners: 1, broad: 0.045, rough: 0.02 },
  jointA: { step: 0.035, loners: 1, broad: 0.045, rough: 0.026 },
  jointB: { step: 0.035, loners: 1, broad: 0.045, rough: 0.026 },
};
/** Floors are trodden, and things lie on them where the core says: this much of the relief is left. */
const TRODDEN = 0.2;
/** Lean of a block's face against its true one (rise over run). */
const LEANS = 0.16;
/** How far joints wander sideways, and up and down (m). */
const WANDER = [0.045, 0.016] as const;

/** Rounding of an old opening: how far out in the very corner, and how far from it that begins (m). */
const CORNERS = { roof: [0.2, 0.55], side: [0.1, 0.32], floor: [0.06, 0.24] } as const;

/** Whatever comes together, a face stands out no more than this (m). */
const MOST_M = 0.34;

/**
 * Up to where the lining stands before it, the rock is as flat as that, and for one triangle more: it is cut off at the
 * lining's end (`render/rock/shapes.ts`), and an edge that stood out there could be looked behind.
 */
export const relief01 = (x: number): number => {
  const t = clamp01((x - LINING_ENDS_X - 0.2) / 0.5);
  return t * t * (3 - 2 * t);
};

/** Where a point of the rock is drawn, before its face stands out. The same for all who share the point, so nothing gapes. */
export function wander(p: Vec3, by: number): Vec3 {
  if (by === 0) return p;
  const at = (n: number) => noise(p[0] * 2.7 + n, p[1] * 2.7 + n * 1.7, p[2] * 2.7 - n) + 0.4 * noise(p[0] * 7.3 - n, p[1] * 7.3, p[2] * 7.3 + n) - 0.7;
  return [p[0] + at(3.1) * 2 * WANDER[0] * by, p[1] + at(11.7) * 2 * WANDER[1] * by, p[2] + at(19.3) * 2 * WANDER[0] * by];
}

/** Rounded corners of the old openings, for a face that lies in the side of one. */
function rounding(n: Vec3, on: Vec3, openings: readonly Box[]): ((p: Vec3) => number) | null {
  const axis = n.findIndex((v) => Math.abs(v) > 0.999);
  if (axis < 0) return null;
  const box = openings.find(({ min, max }) => Math.abs(on[axis]! - (n[axis]! > 0 ? min : max)[axis]!) < 1e-3
    && [0, 1, 2].every((i) => i === axis || (on[i]! > min[i]! - 1e-3 && on[i]! < max[i]! + 1e-3)));
  if (!box) return null;
  return (p) => {
    let out = 0;
    const vary = 0.6 + 0.8 * noise(p[0] * 1.3, p[1] * 1.3 + 9, p[2] * 1.3);
    for (let i = 0; i < 3; i++) if (i !== axis) for (const end of [0, 1]) {
      const awayM = Math.max(0, end ? box.max[i]! - p[i]! : p[i]! - box.min[i]!);
      const [mostM, fromM] = axis === 1 ? (n[1] > 0 ? CORNERS.floor : CORNERS.roof) : i !== 1 ? CORNERS.side : end ? CORNERS.roof : CORNERS.floor;
      if (awayM < fromM) out = Math.max(out, mostM * vary * (1 - awayM / fromM) ** 2);
    }
    return out;
  };
}

/** What decides the look of one face of a block. `seed`: the block's own number in the hill. */
export interface FaceOf { n: Vec3; kind: PlaneKind; middle: Vec3; seed: number }
/** Metres that a point of the face stands out, and the most that it can. `gapes01`: how open the crack is that the point lies on, or 0. `arris`: it lies where the block turns a corner. */
export interface Relief { at(p: Vec3, gapes01: number, arris: boolean): number; mostM: number }

export function reliefOf({ n, kind, middle, seed }: FaceOf, openings: readonly Box[]): Relief {
  const { step, loners, broad, rough } = ROUGH[kind], flat = n[1] > 0.6 ? TRODDEN : 1;
  const own = (k: number) => chance(seed, kind.length * 31 + kind.charCodeAt(kind.length - 1), k);
  const alone = own(4) < loners;
  const tilt = [0, 1, 2].map((k) => (alone ? 2 * own(k) - 1 : 0) * LEANS);
  const depth = alone ? 0.35 + 0.65 * own(3) : 0, round = rounding(n, middle, openings);
  return {
    mostM: (step + broad + rough) * flat,
    at(p, gapes01, arris) {
      const [x, y, z] = p;
      const lean = tilt[0]! * (x - middle[0]) + tilt[1]! * (y - middle[1]) + tilt[2]! * (z - middle[2]);
      const swell = clamp01(1.5 * noise(x * 1.7 + 5, y * 2.1, z * 1.7) - 0.25);
      // Lumps with an edge to them: two slopes meet where the noise turns over.
      const lump = 1 - Math.abs(2 * noise(x * 5.3, y * 6.1 + 3, z * 5.3) - 1) * 1.4;
      let out = Math.max(0, step * depth + lean) + broad * swell + rough * clamp01(lump);
      // The lips of an open crack have crumbled, here a little and there a whole corner.
      if (gapes01 > 0) out -= gapes01 * (0.012 + 0.05 * clamp01(2.2 * noise(x * 4.1 + 17, y * 4.1, z * 4.1) - 0.9));
      // No block has a sharp corner: it is bruised all along, and here and there a hand's breadth is gone.
      if (arris) out = out * 0.75 - 0.006 - 0.085 * clamp01(2.6 * noise(x * 5.1, y * 5.1 + 23, z * 5.1) - 1.15);
      return Math.min(MOST_M, Math.max(arris ? -0.045 : -0.015, out) * flat + (round ? round(p) : 0));
    },
  };
}
