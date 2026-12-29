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
/** The lamp stands on what is no farther under its foot, and hangs on timber no farther from its hook (m). */
const STANDS_M = 0.15, HANGS_M = 0.22;
/** It was hung 7 cm off its rock, on whatever slope: rock farther from its hook than this is only what lies behind (m). */
const HOLDS_M = 0.14;
/** Steeper rock than this holds nothing up (the upward part of its normal). */
const LEVEL = 0.6;
/** Rock seen higher than this over the floor stands in the lamp's way (m). */
const IN_WAY_M = 0.05;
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
  /**
   * The lamp comes down. Rock left below may stand out under it, so it slides off to the nearest floor that is clear. Close
   * to the rock the ground's grid is coarse, and may count the floor into the wall.
   */
  const drop = (item: Readonly<Item>, where: OnFloor) => {
    const { x, y, z } = where.pose;
    let under: number | null = null;
    for (const outM of [0, HANGS_M / 2, HANGS_M]) for (const [dx, dz] of outM ? ROUND : [ROUND[0]!]) {
      const [toX, toZ] = [x + dx * outM, z + dz * outM];
      const floor = ground.floorAt(toX, toZ, y);
      if (floor === null) continue;
      under ??= floor;
      if (floor > y - SETTLES_M || aim.along(hook.set(x, y + HOOK_Y, z), dir.set(dx, 0, dz), outM)) continue;
      const below = aim.along(hook.set(toX, y + HOOK_Y, toZ), dir.set(0, -1, 0), y + HOOK_Y - floor);
      if (below && below.point.y > floor + IN_WAY_M) continue;
      return items.move(item.id, { ...where, pose: { ...where.pose, x: toX, y: floor, z: toZ } });
    }
    lower(item, where, under);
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
    const below = aim.along(hook, dir.set(0, -1, 0), HOOK_Y + STANDS_M);
    if ((below && below.face!.normal.y > LEVEL) || aim.along(hook, dir.set(0, 1, 0), HOLDS_M)) return true;
    return ROUND.some(([dx, dz]) => aim.along(hook, dir.set(dx, 0, dz), HOLDS_M) !== null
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
          if (!holds(where)) drop(item, where);
          continue;
        }
        const { x, y, z } = where.pose;
        if (fresh.has(`${Math.floor(x / ROCK.chunkM)},${Math.floor(z / ROCK.chunkM)}`)) lower(item, where, ground.floorAt(x, z, y));
      }
    },
  };
}
