/**
 * Dev-server only: lets tooling (the e2e test) enter the game and face a station.
 * It moves the player and reads state; every game action still goes through real input.
 */
import * as THREE from 'three';
import { WORLD } from '../contracts/constants';
import type { Stance } from '../contracts/place';
import type { InteractableId } from '../contracts/world';
import { isBlocked } from '../game/movement';
import type { Engine } from './engine';

export function installDebugHook(engine: Engine) {
  const { world, input, player, cameraRig, targetFrom, state, clearSave, probeBar, journey } = engine.internals;

  /** Find a spot the player can really stand where the reticle rests on `object`, as `sees` says. */
  const standBefore = (object: THREE.Object3D, floorAt: (x: number, z: number) => number | null, sees: () => boolean): boolean => {
    object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(object);
    const centre = box.getCenter(new THREE.Vector3());
    for (const distance of [0.9, 1.1, 0.7, 1.3, 1.5]) {
      for (let step = 0; step < 24; step++) {
        const angle = (step / 24) * Math.PI * 2;
        const x = centre.x + Math.sin(angle) * distance;
        const z = centre.z + Math.cos(angle) * distance;
        const y = floorAt(x, z);
        if (y === null) continue;
        const flat = Math.hypot(centre.x - x, centre.z - z);
        const pose = {
          x,
          y,
          z,
          yaw: Math.atan2(-(centre.x - x), -(centre.z - z)),
          pitch: Math.atan2(centre.y - y - WORLD.eyeHeightM, flat),
        };
        cameraRig.update(10, pose, false);
        if (sees()) {
          Object.assign(player, pose);
          return true;
        }
      }
    }
    return false;
  };

  const standAt = (id: InteractableId): boolean => {
    const entry = world.interactables.find((item) => item.id === id);
    return !!entry && standBefore(entry.object, (x, z) => (isBlocked(x, z, world.colliders, world.walkBounds) ? null : 0),
      () => targetFrom(cameraRig.camera) === id);
  };

  /** As `standAt`, for a Journey's fixture or a loose item (`item:12`) in the place the player is in. */
  const standAtFixture = (id: string): boolean => {
    const place = state().place;
    const fixture = journey?.fixtures(place).find((one) => one.id === id);
    if (!journey || !fixture) return false;
    const walk = journey.walk(place);
    return standBefore(fixture.object, (x, z) => {
      const y = walk.floorAt(x, z, player.y);
      return y === null || walk.blocked(x, z, y, WORLD.eyeHeightM) ? null : y;
    }, () => {
      journey.runner.pose({ dtS: 0, timeS: 0, active: false }, place);
      return journey.runner.aimed()?.id === id;
    });
  };

  /** Puts the player somewhere in the place they are in. */
  const put = (at: Partial<Stance>) => void Object.assign(player, at);

  Object.assign(window, {
    __ev: {
      state, standAt, standAtFixture, put,
      fixtures: () => journey?.fixtures(state().place).map((one) => ({ id: one.id, prompt: one.prompt() })) ?? [],
      items: () => journey?.items.all() ?? [],
      enter: () => input.forceActive(true), leave: () => input.forceActive(false), clearSave, probeBar,
    },
  });
}
