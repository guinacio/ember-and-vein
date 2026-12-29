/** Ways out (docs/19 "Getting out of a pit"): what can be climbed from here, and whether the player is shut in. */
import { BODY, type WalkSpace } from '../../contracts/place';

/** The highest ledge a person gets up on with their arms (m). */
export const CLIMB_M = 1.35;
const REACHES_M = [0.45, 0.6, 0.8] as const;
type Point = Readonly<{ x: number; y: number; z: number }>;

/** The lowest ledge ahead that is more than a step up, with room over it and over the climber. */
export function ledgeAhead(walk: WalkSpace, from: Point, yaw: number): Point | null {
  for (const far of REACHES_M) {
    const x = from.x - Math.sin(yaw) * far, z = from.z - Math.cos(yaw) * far;
    for (let y = from.y; y <= from.y + CLIMB_M; y += BODY.stepM) {
      const floor = walk.floorAt(x, z, y);
      if (floor === null || floor <= from.y + BODY.stepM || floor > from.y + CLIMB_M) continue;
      // Up through the space over one's own feet, then across.
      if (!walk.blocked(x, z, floor, BODY.crouchedM) && !walk.blocked(from.x, from.z, floor, BODY.crouchedM - 0.2)) return { x, y: floor, z };
    }
  }
  return null;
}

const GRID_M = 0.25;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * Whether everywhere the player can walk to is less than `most` small squares, and where one could climb out of it.
 * Slow for a frame: ask only when the player has pushed against something for a while.
 */
export function shutIn(walk: WalkSpace, from: Point, most = 260): { climbs: boolean } | null {
  const seen = new Set<string>();
  const queue: Point[] = [from];
  let climbs = false;
  const key = ({ x, z }: Point) => `${Math.round((x - from.x) / GRID_M)},${Math.round((z - from.z) / GRID_M)}`;
  seen.add(key(from));
  for (let i = 0; i < queue.length; i++) {
    if (queue.length > most) return null;
    const here = queue[i]!;
    for (const [dx, dz] of STEPS) {
      const x = here.x + dx * GRID_M, z = here.z + dz * GRID_M;
      if (seen.has(key({ x, y: 0, z }))) continue;
      const y = walk.floorAt(x, z, here.y);
      if (y !== null && !walk.blocked(x, z, y, BODY.crouchedM)) {
        seen.add(key({ x, y: 0, z }));
        queue.push({ x, y, z });
      } else climbs ||= ledgeAhead(walk, here, Math.atan2(-dx, -dz)) !== null;
    }
  }
  return { climbs };
}
