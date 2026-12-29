/** The workshop (track W, docs/05): what is built, what it gives, and where things are kept. So far the ruin. */
import * as THREE from 'three';
import { RUINED_HEARTH, type Provides } from '../../contracts/building';
import { DOOR, RACK, ROOM } from '../../world/layout';
import { createYard } from '../../world/yard';
import type { AreaHost, BuildingArea } from '../areas/area';
import { createCarry, unseenBox } from './carry';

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

/** The front wall, the only one with things in reach on both sides of it. */
function frontWall(): THREE.Object3D {
  const [z0, z1] = [ROOM.maxZ, ROOM.maxZ + ROOM.wallT];
  const wall = new THREE.Group();
  for (const [x0, x1, y0] of [[ROOM.minX - ROOM.wallT, DOOR.minX, 0], [DOOR.maxX, ROOM.maxX + ROOM.wallT, 0], [DOOR.minX, DOOR.maxX, DOOR.topY]] as const) {
    wall.add(unseenBox(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, ROOM.ridgeY, z1))));
  }
  return wall;
}

export function createBuilding(host: AreaHost): BuildingArea {
  const yard = createYard(host.scenes.smithy);
  const carry = createCarry(host, () => RUIN);
  const wall = frontWall();
  return {
    id: 'building',
    provides: () => RUIN,
    plans: () => [],
    startPlan() {},
    fixtures: carry.fixtures,
    colliders: () => yard.colliders,
    elsewhere: () => carry.elsewhere,
    solid: (place) => (place === 'smithy' ? wall : null),
    update: carry.update,
  };
}
