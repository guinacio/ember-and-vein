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
/** West last: it is tried first, and in the mine the way out lies there. */
const STEPS = [[1, 0], [0, 1], [0, -1], [-1, 0]] as const;
/** So many small squares of ground are the way out themselves, where none is named. */
const OPEN_GROUND = 260;

/**
 * Whether the player can walk to no way out from here, and if so whether climbing would take them to one. `isOut` knows
 * the ways out of this place; without it a wide enough piece of ground is one.
 * Slow for a frame: ask only when the player has pushed against something for a while.
 */
export function shutIn(walk: WalkSpace, from: Point, isOut?: (at: Point) => boolean): { climbs: boolean } | null {
  const seen = new Set<string>();
  const key = ({ x, z }: Omit<Point, 'y'>) => `${Math.round((x - from.x) / GRID_M)},${Math.round((z - from.z) / GRID_M)}`;
  /** Walks everywhere from here. Gives where that ends, against what; null when it leads out. */
  const wander = (start: Point) => {
    const open: Point[] = [start];
    const sides: { at: Point; yaw: number }[] = [];
    let squares = 0;
    seen.add(key(start));
    for (let at = open.pop(); at; at = open.pop()) {
      if (!isOut && ++squares > OPEN_GROUND) return null;
      for (const [dx, dz] of STEPS) {
        const x = at.x + dx * GRID_M, z = at.z + dz * GRID_M;
        if (seen.has(key({ x, z }))) continue;
        if (isOut?.({ x, y: at.y, z })) return null;
        const y = walk.floorAt(x, z, at.y);
        if (y === null || walk.blocked(x, z, y, BODY.crouchedM)) sides.push({ at, yaw: Math.atan2(-dx, -dz) });
        else {
          seen.add(key({ x, z }));
          open.push({ x, y, z });
        }
      }
    }
    return sides;
  };

  const sides = wander(from);
  if (!sides) return null;
  // A heap in a closed drift can be climbed too, and leads nowhere: only what lies beyond tells.
  for (let side = sides.pop(); side; side = sides.pop()) {
    const up = ledgeAhead(walk, side.at, side.yaw);
    if (!up || seen.has(key(up))) continue;
    const beyond = wander(up);
    if (!beyond) return { climbs: true };
    sides.push(...beyond);
  }
  return { climbs: false };
}
