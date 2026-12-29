/**
 * Dev-server only: lets tooling (the e2e test) enter the game and face a station.
 * It moves the player and reads state; every game action still goes through real input.
 */
import * as THREE from 'three';
import { WORLD } from '../contracts/constants';
import type { InteractableId } from '../contracts/world';
import { isBlocked } from '../game/movement';
import type { Engine } from './engine';

export function installDebugHook(engine: Engine) {
  const { world, camera, input, player, cameraRig, findTarget, state, clearSave, probeBar } = engine.internals;

  /** Find a spot the player can really stand where the reticle rests on `id`. */
  const standAt = (id: InteractableId): boolean => {
    const entry = world.interactables.find((item) => item.id === id);
    if (!entry) return false;
    entry.object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(entry.object);
    const centre = box.getCenter(new THREE.Vector3());
    const location = state().location;
    for (const distance of [0.9, 1.1, 0.7, 1.3, 1.5]) {
      for (let step = 0; step < 24; step++) {
        const angle = (step / 24) * Math.PI * 2;
        const x = centre.x + Math.sin(angle) * distance;
        const z = centre.z + Math.cos(angle) * distance;
        if (isBlocked(x, z, world.colliders, world.walkBounds)) continue;
        const flat = Math.hypot(centre.x - x, centre.z - z);
        const pose = {
          x,
          y: 0,
          z,
          yaw: Math.atan2(-(centre.x - x), -(centre.z - z)),
          pitch: Math.atan2(centre.y - WORLD.eyeHeightM, flat),
        };
        cameraRig.update(10, pose, false);
        if (findTarget(camera, location) === id) {
          Object.assign(player, pose);
          return true;
        }
      }
    }
    return false;
  };

  Object.assign(window, {
    __ev: { state, standAt, enter: () => input.forceActive(true), leave: () => input.forceActive(false), clearSave, probeBar },
  });
}
