/** What lies about on the hill's ground, and the lamp on its hook: nothing stays in the air when the rock that held it is gone. */
import * as THREE from 'three';
import type { Item, Where } from '../../contracts/item';
import type { WalkSpace } from '../../contracts/place';
import { ROCK, type RockSnapshot } from '../../contracts/rock';
import { feetOf } from '../../world/mine';
import { HOOK_Y } from '../../world/mine/lamp';
import type { AreaHost } from '../areas/area';
import { isKnown } from '../rockWalk';
import type { Aim } from './aim';
import type { Kit } from './kit';

/** Ground that goes down by less than this leaves a thing where it lies (m). */
const SETTLES_M = 0.02;
/** The lamp stands on what is no farther under its foot, and hangs on what is no farther from its hook (m). */
const STANDS_M = 0.15, HANGS_M = 0.22;
/** Eight ways round, level. */
const ROUND = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)] as const);

type OnFloor = Extract<Where, { at: 'floor' }>;
type Ground = Pick<WalkSpace, 'floorAt'> & { covers(where: OnFloor): boolean };

export function createStrewn(host: AreaHost, aim: Aim, kit: Kit, ground: Ground) {
  const { items, rock } = host;
  const [hook, dir] = [new THREE.Vector3(), new THREE.Vector3()];
  let timber = '';

  /** `y` null: the rock has not told of this ground, or the thing lies buried. */
  const lower = (item: Readonly<Item>, where: OnFloor, y: number | null) => {
    if (y !== null && y < where.pose.y - SETTLES_M) items.move(item.id, { ...where, pose: { ...where.pose, y } });
  };
  /** The floor under a lamp that hung close to the rock: the ground's grid is coarse, and may count it into the wall. */
  const floorBelow = ({ pose: { x, y, z } }: OnFloor): number | null => {
    for (const [dx, dz] of [[0, 0], ...ROUND] as const) {
      const floor = ground.floorAt(x + dx * HANGS_M, z + dz * HANGS_M, y);
      if (floor !== null) return floor;
    }
    return null;
  };
  const holds = ({ pose: { x, y, z } }: OnFloor): boolean => {
    const { chunks, props } = rock.near();
    hook.set(x, y + HOOK_Y, z);
    for (const post of props) {
      if (hook.y < post.at[1] - HANGS_M || hook.y > post.at[1] + post.heightM + HANGS_M) continue;
      if (feetOf(post).some((foot) => Math.hypot(foot.x - x, foot.z - z) < post.thicknessM / 2 + HANGS_M)) return true;
    }
    const floor = ground.floorAt(x, z, y);
    if (floor !== null && floor > y - STANDS_M) return true;
    if (aim.along(hook, dir.set(0, -1, 0), HOOK_Y + STANDS_M) || aim.along(hook, dir.set(0, 1, 0), HANGS_M)) return true;
    return ROUND.some(([dx, dz]) => aim.along(hook, dir.set(dx, 0, dz), HANGS_M) !== null
      || !isKnown(chunks, { x: x + dx * HANGS_M, y: hook.y, z: z + dz * HANGS_M }));
  };

  return {
    /** New rock has come, or timber, or the ground has gone down: after it can be asked for and drawn. */
    changed({ chunks, opens, props }: Pick<RockSnapshot, 'chunks' | 'opens' | 'props'>) {
      const standing = props.map(({ id }) => id).join();
      const fresh = new Set([...chunks, ...opens].map(({ key: [x, , z] }) => `${x},${z}`));
      if (fresh.size === 0 && standing === timber) return;
      timber = standing;
      const { lamp, floor } = kit.now();
      for (const item of floor) {
        const where = item.where as OnFloor;
        if (!ground.covers(where)) continue;
        if (item.id === lamp?.id) {
          if (!holds(where)) lower(item, where, floorBelow(where));
          continue;
        }
        const { x, y, z } = where.pose;
        if (fresh.has(`${Math.floor(x / ROCK.chunkM)},${Math.floor(z / ROCK.chunkM)}`)) lower(item, where, ground.floorAt(x, z, y));
      }
    },
  };
}
