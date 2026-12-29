/** The workshop (track W, docs/05): what is built, what it gives, and where things are kept. So far the ruin. */
import { RUINED_HEARTH, type Provides } from '../../contracts/building';
import { RACK } from '../../world/layout';
import { createYard } from '../../world/yard';
import type { AreaHost, BuildingArea } from '../areas/area';
import { createCarry } from './carry';

const RUIN: Provides = {
  hearth: RUINED_HEARTH,
  draught: 1.2,
  stations: new Set(['hearth', 'bellows', 'anvil', 'tub', 'magnet']),
  units: [],
  holders: [{
    id: 'rack', name: 'Rack', place: 'smithy', takes: ['bar', 'tool', 'blade'], maxKg: 60,
    slots: [0, 1, 2, 3].map((n) => ({ x: (RACK.minX + RACK.maxX) / 2, y: RACK.topY, z: RACK.minZ + 0.08 + n * 0.09, yaw: 0, roll: 0 })),
  }],
  barrow: false,
  chimneyM: 0,
};

export function createBuilding(host: AreaHost): BuildingArea {
  const yard = createYard(host.scenes.smithy);
  const carry = createCarry(host, () => RUIN);
  return {
    id: 'building',
    provides: () => RUIN,
    fixtures: carry.fixtures,
    colliders: () => yard.colliders,
    elsewhere: () => carry.elsewhere,
    update: carry.update,
  };
}
