/**
 * The pose resolver (M1): turns the pose the hands ask for into one the smith can hold. Pure.
 *
 * The request is clamped to reach, one axis at a time. A step that would need the tong end higher or lower than
 * the hand can hold is cut back, by bisection, to the last pose that can be held. Because the boundary is found
 * rather than stepped to, the same gestures end on the same pose whatever the frame rate. No pose can put the bar
 * inside the anvil: the contact solver rests it on whatever is under it.
 */
import type { AnvilGeometry } from '../contracts/anvil';
import type { BilletShape } from '../contracts/billet';
import type { BarPose } from '../contracts/handling';
import type { Grip } from '../contracts/workpiece';
import { restHeight } from './contact';

/** Where the bar lands when laid on the anvil: today's anvil anchor (`BAR_POSES.anvil`) in the anvil frame. */
export const ANVIL_HOME: Readonly<BarPose> = { x: -0.235, z: 0, tiltRad: 0 };

/** Base game: laid across the horn, the free end away from the smith, where the horn is about as thick as a wrist. */
export const HORN_HOME: Readonly<BarPose> = { x: -0.36, z: 0.2, tiltRad: 0, across: true };

/** What the tongs hand can reach and hold, in the anvil frame. */
export const REACH = {
  x: [-0.8, -0.05],
  z: [-0.1, 0.1],
  tiltRad: [-0.25, 0.25],
  /** Height of the tong axis at the held end, from the face (m). */
  heldY: [-0.1, 0.1],
} as const satisfies Record<string, readonly [number, number]>;

/** The same for a bar laid across: along the horn or the face, and from hard against it to a long overhang beyond. */
const REACH_ACROSS = { ...REACH, x: [-0.53, 0.18], z: [0.03, 0.55], heldY: [-0.16, 0.1] } as const;
const REACH_OVER_FACE = { ...REACH, x: [-0.8, 0.12] } as const;
const reachOf = (pose: Readonly<BarPose>, ctx: PoseContext) => (pose.across ? REACH_ACROSS : ctx.overFace ? REACH_OVER_FACE : REACH);

/** Everything other than the pose that decides where the bar rests. */
export interface PoseContext {
  shape: Readonly<BilletShape>;
  grip: Readonly<Grip>;
  rollRad: number;
  anvil: AnvilGeometry;
  /** Base game: the tongs may come over the face, so a short bar reaches the holes by the heel. */
  overFace?: boolean;
}

const AXES = ['x', 'z', 'tiltRad'] as const;
const BISECTIONS = 16;
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.max(min, Math.min(max, value));

/** How far the tong end is outside what the hand can hold (m); 0 for a pose that can be held. */
export function strain(pose: Readonly<BarPose>, ctx: PoseContext): number {
  const heldY = restHeight(ctx.shape, ctx.grip, pose, ctx.rollRad, ctx.anvil);
  const [low, high] = reachOf(pose, ctx).heldY;
  return Math.max(0, heldY - high, low - heldY);
}

export const canHold = (pose: Readonly<BarPose>, ctx: PoseContext): boolean => strain(pose, ctx) === 0;

/** Clamp a pose to reach, without the height check. */
export const withinReach = (pose: Readonly<BarPose>): BarPose =>
  ({ x: clamp(pose.x, REACH.x), z: clamp(pose.z, REACH.z), tiltRad: clamp(pose.tiltRad, REACH.tiltRad) });

/**
 * Moves `current` by `delta`, one axis at a time, keeping every intermediate pose holdable. A pose that is
 * already out of hold (the shape or the roll changed under it) may move only in ways that make it no worse.
 */
export function resolvePose(current: Readonly<BarPose>, delta: Readonly<BarPose>, ctx: PoseContext): BarPose {
  let pose: BarPose = { ...current };
  let base = strain(pose, ctx);
  for (const axis of AXES) {
    if (delta[axis] === 0) continue;
    const from = pose[axis];
    const to = clamp(from + delta[axis], reachOf(pose, ctx)[axis]);
    if (to === from) continue;
    // t = 1 lands exactly on the target: `from + (to - from)` can round past a reach limit.
    const at = (t: number): BarPose => ({ ...pose, [axis]: t === 1 ? to : from + (to - from) * t });
    const ok = (t: number) => strain(at(t), ctx) <= base;
    if (ok(1)) {
      pose = at(1);
    } else {
      let lo = 0, hi = 1;
      for (let n = 0; n < BISECTIONS; n++) {
        const mid = (lo + hi) / 2;
        if (ok(mid)) lo = mid;
        else hi = mid;
      }
      pose = at(lo);
    }
    base = strain(pose, ctx);
  }
  return pose;
}
