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

  return { x, z, speed: Math.hypot(x - from.x, z - from.z) / dtS, ...footing };
}
