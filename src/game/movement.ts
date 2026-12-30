/** Walking: a body on a `WalkSpace` (contracts/place.ts), which says where the floor is and what is in the way. */
import { BODY, type WalkSpace } from '../contracts/place';
import type { FloorBox } from '../contracts/world';

export const PLAYER = { radius: 0.25, speed: 1.9 } as const;

export interface MoveInput {
  /** -1..1 */
  forward: number;
  /** -1..1, positive to the right */
  strafe: number;
}

export function isBlocked(x: number, z: number, colliders: readonly FloorBox[], bounds: FloorBox): boolean {
  const r = PLAYER.radius;
  if (x - r < bounds.minX || x + r > bounds.maxX || z - r < bounds.minZ || z + r > bounds.maxZ) return true;
  return colliders.some((c) => {
    const dx = x - Math.min(Math.max(x, c.minX), c.maxX);
    const dz = z - Math.min(Math.max(z, c.minZ), c.maxZ);
    return dx * dx + dz * dz < r * r;
  });
}

/** A flat floor at height 0 with boxes on it that nobody steps over or fits under. */
export function floorBoxes(colliders: readonly FloorBox[], bounds: FloorBox): WalkSpace {
  return {
    floorAt: () => 0,
    blocked: (x, z) => isBlocked(x, z, colliders, bounds),
  };
}

/** The floor under a body, and whether it has to crouch there. */
interface Footing {
  y: number;
  crouching: boolean;
}

/**
 * How a body that stood at height `fromY` stands at (x, z): upright if that fits, else crouching. Null: there is no
 * floor, or it does not fit. `floorAt` offers no floor above a step up, and any floor below is simply followed.
 */
function footingAt(walk: WalkSpace, x: number, z: number, fromY: number): Footing | null {
  const y = walk.floorAt(x, z, fromY);
  if (y === null) return null;
  if (!walk.blocked(x, z, y, BODY.standingM)) return { y, crouching: false };
  return walk.blocked(x, z, y, BODY.crouchedM) ? null : { y, crouching: true };
}

/** A way round what blocks a step is looked for so far to each side, the nearest first, and it has to be open this far ahead there (m). */
const ROUND_M = [0.2, 0.3, 0.4], SIDES = [1, -1], AHEAD_M = 0.1;

/**
 * One frame of walking. Axes resolve separately so the player slides along walls. Standing still also follows the
 * floor and crouches or rises, since a place may change around the player.
 */
export function stepPlayer(
  from: { x: number; y: number; z: number },
  yaw: number,
  input: MoveInput,
  dtS: number,
  walk: WalkSpace,
): { x: number; y: number; z: number; speed: number; crouching: boolean } {
  const here = footingAt(walk, from.x, from.z, from.y);
  let footing: Footing = here ?? { y: from.y, crouching: false };
  const length = Math.hypot(input.forward, input.strafe);
  if (length === 0 || dtS <= 0) return { x: from.x, z: from.z, speed: 0, ...footing };

  const step = (PLAYER.speed * dtS) / Math.max(length, 1);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const dx = (-sin * input.forward + cos * input.strafe) * step;
  const dz = (-cos * input.forward - sin * input.strafe) * step;

  // A player already inside something solid must still be able to walk out, but never off the floor.
  const wayOut = (toX: number, toZ: number): Footing | null => {
    const y = here ? null : walk.floorAt(toX, toZ, footing.y);
    return y === null ? null : { y, crouching: false };
  };
  const enter = (toX: number, toZ: number): boolean => {
    const next = footingAt(walk, toX, toZ, footing.y) ?? wayOut(toX, toZ);
    if (next) footing = next;
    return next !== null;
  };
  let { x, z } = from;
  if (enter(x + dx, z)) x += dx;
  if (enter(x, z + dz)) z += dz;
  // Against a post, or a wall that runs askew, neither axis is free where a step a little to one side is.
  const strideM = Math.hypot(dx, dz);
  if (walk.sidesteps && here && Math.hypot(x - from.x, z - from.z) < strideM / 3) {
    const ux = dx / strideM, uz = dz / strideM;
    /** The footing there, unless it is over an edge: nobody is taken down one by walking at a wall. */
    const level = (toX: number, toZ: number): Footing | null => {
      const there = footingAt(walk, toX, toZ, from.y);
      return there && there.y > from.y - BODY.stepM ? there : null;
    };
    round: for (const asideM of ROUND_M) {
      for (const side of SIDES) {
        const toX = from.x - dz * side, toZ = from.z + dx * side;
        const next = level(from.x + ux * AHEAD_M - uz * side * asideM, from.z + uz * AHEAD_M + ux * side * asideM) && level(toX, toZ);
        if (!next) continue;
        footing = next;
        [x, z] = [toX, toZ];
        break round;
      }
    }
  }

  return { x, z, speed: Math.hypot(x - from.x, z - from.z) / dtS, ...footing };
}
