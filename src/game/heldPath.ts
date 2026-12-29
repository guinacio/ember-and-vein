/**
 * Where the points of a held bar are when it does not lie straight along the anvil: bent, or laid across it (docs/04
 * §8.3). `contact.ts` rests such a bar point by point, and tries it in many poses a frame.
 *
 * The outline as the hand holds it depends on the bar, the end held and the roll, never on the pose, so it is worked out
 * once and kept until one of them changes. The forge changes a shape in place: what was kept is told from what is there
 * now by its numbers, not by the object.
 */
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import type { BarPose } from '../contracts/handling';
import { newSpine } from '../contracts/spine';
import type { Grip } from '../contracts/workpiece';
import { heldBar, heldPoint } from './spine';

const N = BILLET.stations;
const R = BILLET.radial;

/** Places along each slab whose outline can touch, and which of the contact's three samples each counts toward. */
const SLOTS = [0, 1, 1, 2, 2] as const;
const PER_SLAB = SLOTS.length * R * 3;

const held = newSpine();
/** The outline points, xyz in the hand's frame, and per slab the box they lie in: from xyz, to xyz. */
const points = new Float64Array(N * PER_SLAB);
const boxes = new Float64Array(N * 6);
/** What they were worked out for. */
const kept = { end: '' as Grip['end'] | '', rollRad: 0, numbers: [N, N * 2, N * 2, N * R * 2].map((size) => new Float32Array(size)) };
const STRAIGHT = new Float32Array(N * 2);

const same = (a: Float32Array, b: Float32Array) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
};

function hold(shape: Readonly<BilletShape>, grip: Readonly<Grip>, rollRad: number): void {
  const now = [shape.ds, shape.offset, shape.bend ?? STRAIGHT, shape.section];
  if (kept.end === grip.end && kept.rollRad === rollRad && now.every((values, k) => same(values, kept.numbers[k]!))) return;
  Object.assign(kept, { end: grip.end, rollRad });
  now.forEach((values, k) => kept.numbers[k]!.set(values));
  heldBar(shape, grip, rollRad, held);
  const spot = [0, 0, 0];
  let at = 0;
  for (let i = 0; i < N; i++) {
    const ou = shape.offset[2 * i]!, ov = shape.offset[2 * i + 1]!;
    boxes.fill(Infinity, i * 6, i * 6 + 3).fill(-Infinity, i * 6 + 3, i * 6 + 6);
    for (let k = 0; k < SLOTS.length; k++) for (let j = 0; j < R; j++, at += 3) {
      const n = (i * R + j) * 2;
      points.set(heldPoint(held, shape, i, k / (SLOTS.length - 1), shape.section[n]! + ou, shape.section[n + 1]! + ov, spot), at);
      for (let a = 0; a < 3; a++) {
        boxes[i * 6 + a] = Math.min(boxes[i * 6 + a]!, spot[a]!);
        boxes[i * 6 + 3 + a] = Math.max(boxes[i * 6 + 3 + a]!, spot[a]!);
      }
    }
  }
}

/** A point on the anvil: `rise` is its height over the tong axis at the held end. */
export interface PathPoint {
  x: number;
  z: number;
  rise: number;
}

/** A held bar laid on the anvil in one pose. Good until the next `layPath`. */
export interface LaidPath {
  /** Along the anvil, slab `i` lies from `x0` to `x1`; no point of it is lower over the tong axis than `lowest`. */
  span(i: number): Readonly<{ x0: number; x1: number; lowest: number }>;
  /** Every outline point of slab `i`: the sample it counts toward, its place in the outline, and where it is. */
  each(i: number, visit: (sample: number, j: number, x: number, z: number, rise: number) => void): void;
  /** The point at (vertical, lateral) in slab `i`'s rolled section, halfway along it or at `along01`. Reused by the next. */
  spot(i: number, vertical: number, lateral: number, along01?: number): Readonly<PathPoint>;
}

export function layPath(shape: Readonly<BilletShape>, grip: Readonly<Grip>, pose: Readonly<BarPose>, rollRad: number): LaidPath {
  hold(shape, grip, rollRad);
  const cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  const c = Math.cos(rollRad), s = Math.sin(rollRad), f = grip.end === 'tip' ? -1 : 1;
  const across = pose.across === true;
  const reach = { x0: 0, x1: 0, lowest: 0 };
  const found = { x: 0, z: 0, rise: 0 };
  const at = [0, 0, 0];
  return {
    span(i) {
      const b = i * 6;
      const x0 = boxes[b]!, y0 = boxes[b + 1]!, x1 = boxes[b + 3]!, y1 = boxes[b + 4]!;
      // Within reach cos > 0, so each of these is at an end of the box.
      reach.x0 = across ? pose.x + boxes[b + 2]! : pose.x + (x0 * cos + (sin > 0 ? y0 : y1) * sin);
      reach.x1 = across ? pose.x + boxes[b + 5]! : pose.x + (x1 * cos + (sin > 0 ? y1 : y0) * sin);
      reach.lowest = -(sin > 0 ? x1 : x0) * sin + y0 * cos;
      return reach;
    },
    each(i, visit) {
      let p = i * PER_SLAB;
      for (let k = 0; k < SLOTS.length; k++) for (let j = 0; j < R; j++, p += 3) {
        const x = points[p]!, y = points[p + 1]!, z = points[p + 2]!;
        const along = x * cos + y * sin;
        visit(SLOTS[k]!, j, across ? pose.x + z : pose.x + along, across ? pose.z - along : pose.z + z, -x * sin + y * cos);
      }
    },
    spot(i, vertical, lateral, along01 = 0.5) {
      const [x, y, z] = heldPoint(held, shape, i, along01, f * (lateral * c - vertical * s), vertical * c + lateral * s, at) as [number, number, number];
      const along = x * cos + y * sin;
      found.x = across ? pose.x + z : pose.x + along;
      found.z = across ? pose.z - along : pose.z + z;
      found.rise = -x * sin + y * cos;
      return found;
    },
  };
}
