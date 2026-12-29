/** Where a Journey can be walked in the smithy's scene: the room, the doorway, the yard and the adit as far as the bend. */
import type { WalkSpace } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import type { FloorBox } from '../../contracts/world';
import { isBlocked, PLAYER } from '../../game/movement';
import type { Ground } from './area';

const NONE: readonly FloorBox[] = [];
/** Regions reach this far into each other, so that a body can pass from one to the next. */
const LAP_M = 2 * PLAYER.radius + 0.1;

/** Everywhere within half its width of a line on the floor. */
function alongLine(line: readonly (readonly [number, number])[], halfWidthM: number) {
  return (x: number, z: number): boolean => {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
      const dx = bx - ax, dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= halfWidthM) return true;
    }
    return false;
  };
}

/**
 * `colliders` stand on the level floor everywhere. `grounds` are the parts whose floor is not level: the bog cut. A body
 * across the edge of one must fit in both.
 */
export function smithyGround(room: FloorBox, colliders: () => Iterable<readonly FloorBox[]>, grounds: () => Iterable<Ground>): WalkSpace {
  const { door, yard, adit } = SITE;
  const boxes: readonly FloorBox[] = [room, { ...door, minZ: door.minZ - LAP_M, maxZ: door.maxZ + LAP_M }, yard];
  const inAdit = alongLine([[adit.line[0][0] - LAP_M, adit.line[0][1]], ...adit.line], adit.widthM / 2 - PLAYER.radius);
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
  };
}

/** A body at (x, z) does not touch the box. */
function clear(x: number, z: number, box: FloorBox): boolean {
  const dx = Math.max(box.minX - x, 0, x - box.maxX), dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return dx * dx + dz * dz >= PLAYER.radius * PLAYER.radius;
}
