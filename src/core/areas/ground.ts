/** Where a Journey can be walked in the smithy's scene: the room, the doorway, the yard and the adit as far as the bend. */
import type { WalkSpace } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import type { FloorBox } from '../../contracts/world';
import { nearLine, type NearLine } from '../../game/line';
import { isBlocked, PLAYER } from '../../game/movement';
import type { Ground } from './area';

const NONE: readonly FloorBox[] = [];
/** Regions reach this far into each other, so that a body can pass from one to the next. */
const LAP_M = 2 * PLAYER.radius + 0.1;
/**
 * How far off the middle of the adit a body can be in its old lining (m). It keeps a hand's breadth off the boards: the rock's
 * own walls behind them are up to 5 cm nearer on the slanting leg, and whoever came round the bend along the lining stood in
 * them on the other side, where the scenes change places.
 */
export const LINED_ROOM_M = SITE.adit.widthM / 2 - PLAYER.radius - 0.07;

/**
 * `colliders` stand on the level floor everywhere. `grounds` are the parts whose floor is not level: the bog cut. A body
 * across the edge of one must fit in both.
 */
export function smithyGround(room: FloorBox, colliders: () => Iterable<readonly FloorBox[]>, grounds: () => Iterable<Ground>): WalkSpace {
  const { door, yard, adit } = SITE;
  const boxes: readonly FloorBox[] = [room, { ...door, minZ: door.minZ - LAP_M, maxZ: door.maxZ + LAP_M }, yard];
  const line = [[adit.line[0][0] - LAP_M, adit.line[0][1]], ...adit.line] as const, middle: NearLine = { x: 0, z: 0, farM: 0 };
  const inAdit = (x: number, z: number) => nearLine(line, x, z, middle).farM <= LINED_ROOM_M;
  const groundAt = (x: number, z: number): WalkSpace | null => {
    for (const ground of grounds()) if (ground.covers(x, z)) return ground.walk;
    return null;
  };
  return {
    floorAt: (x, z, fromY) => {
      const own = groundAt(x, z);
      return own ? own.floorAt(x, z, fromY) : 0;
    },
    blocked(x, z, y, heightM) {
      if (!boxes.some((box) => !isBlocked(x, z, NONE, box)) && !inAdit(x, z)) return true;
      for (const some of colliders()) if (some.some((box) => !clear(x, z, box))) return true;
      const own = groundAt(x, z);
      // Out on the level a step down into a cut is open air, so only the cut itself can stop a body in it.
      return own ? own.blocked(x, z, y, heightM) : false;
    },
    sidesteps: true,
  };
}

/** A body at (x, z) does not touch the box. */
function clear(x: number, z: number, box: FloorBox): boolean {
  const dx = Math.max(box.minX - x, 0, x - box.maxX), dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return dx * dx + dz * dz >= PLAYER.radius * PLAYER.radius;
}
