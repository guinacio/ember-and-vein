/** What every work of the smelter's shares, and what the area asks of each. */
import type { Group } from 'three';
import type { SmeltUnit } from '../../contracts/building';
import type { FloorBox } from '../../contracts/world';
import type { SmeltSound } from '../../audio/smelting';
import type { SmeltEvent } from '../../smelt/types';
import type { YardAir } from '../../world/smelting/air';
import { target } from '../../world/smelting/parts';
import type { AreaFrame, AreaHost, Fixture } from '../areas/area';
import { at, type Bench } from './bench';
import type { SmeltClient } from './client';

export interface Yard {
  readonly host: AreaHost;
  readonly bench: Bench;
  readonly core: SmeltClient;
  readonly air: YardAir;
  /** Null until there is sound. */
  sound(): SmeltSound | null;
}

/** One unit, once it is built. */
export interface Work {
  readonly fixtures: readonly Fixture[];
  /** The next frame, whoever has the hands. */
  update(frame: AreaFrame): void;
  heard?(event: SmeltEvent): void;
  /** For browser tests. */
  debugState?(): Record<string, unknown>;
}

/** Stands a unit's picture where the workshop built it, with a floor nobody walks through. */
export function stand(host: AreaHost, unit: SmeltUnit, view: { group: Group; halfM: number }): FloorBox {
  const { x, y, z, yaw } = unit.pose;
  view.group.position.set(x, y, z);
  view.group.rotation.y = yaw;
  host.scenes[unit.place].add(view.group);
  return { minX: x - view.halfM, maxX: x + view.halfM, minZ: z - view.halfM, maxZ: z + view.halfM };
}

export const spotOf = (unit: SmeltUnit, [right, up, back]: readonly [number, number, number]) => at(unit, right, up, -back);
export { target };
