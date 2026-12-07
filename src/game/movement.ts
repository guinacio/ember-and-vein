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

/** Axes resolve separately so the player slides along walls. */
export function stepPlayer(
  from: { x: number; z: number },
  yaw: number,
  input: MoveInput,
  dtS: number,
  colliders: readonly FloorBox[],
  bounds: FloorBox,
): { x: number; z: number; speed: number } {
  const length = Math.hypot(input.forward, input.strafe);
  if (length === 0 || dtS <= 0) return { x: from.x, z: from.z, speed: 0 };

  const step = (PLAYER.speed * dtS) / Math.max(length, 1);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const dx = (-sin * input.forward + cos * input.strafe) * step;
  const dz = (-cos * input.forward - sin * input.strafe) * step;

  // A player already inside a collider must still be able to walk out.
  const stuck = isBlocked(from.x, from.z, colliders, bounds);
  let { x, z } = from;
  if (stuck || !isBlocked(x + dx, z, colliders, bounds)) x += dx;
  if (stuck || !isBlocked(x, z + dz, colliders, bounds)) z += dz;

  return { x, z, speed: Math.hypot(x - from.x, z - from.z) / dtS };
}
