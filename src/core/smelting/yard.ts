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

/** What `E` does here now, as the prompt says it. Without an act there are only the words. */
export interface Offer {
  words: string;
  act?(): void;
}

/** How long a press waits for the core to have heard the last command (s). */
const WAIT_S = 0.5;
/**
 * What is offered goes by the core's last word, so nothing is done while the core has a command still to hear. A press in
 * those few frames is kept, and done as soon as the core is ready, if the same thing is still on offer: a second tap on
 * "light it" must not close the vents.
 */
export function createPress(settled: () => boolean) {
  let kept: { offer(): Offer | null; words: string; leftS: number } | null = null;
  return {
    press(offer: () => Offer | null): void {
      const now = offer();
      kept = null;
      if (!now?.act) return;
      if (settled()) now.act();
      else kept = { offer, words: now.words, leftS: WAIT_S };
    },
    update({ dtS, active }: AreaFrame): void {
      if (!kept) return;
      kept.leftS -= dtS;
      if (!active || kept.leftS < 0) kept = null;
      else if (settled()) {
        const { offer, words } = kept, now = offer();
        kept = null;
        if (now?.words === words) now.act?.();
      }
    },
  };
}

export interface Yard {
  readonly host: AreaHost;
  readonly bench: Bench;
  readonly core: SmeltClient;
  readonly air: YardAir;
  /** Does what is offered: now, or as soon as the core has heard all it was told. */
  press(offer: () => Offer | null): void;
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
