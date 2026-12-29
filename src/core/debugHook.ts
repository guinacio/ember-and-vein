/**
 * Dev-server only: lets tooling (the e2e test) enter the game and face a station.
 * It moves the player and reads state; every game action still goes through real input.
 */
import * as THREE from 'three';
import { WORLD } from '../contracts/constants';
import type { PlaceId, Stance } from '../contracts/place';
import type { InteractableId } from '../contracts/world';
import { isBlocked } from '../game/movement';
import type { Journey } from './areas/journey';
import type { Engine } from './engine';
import type { Host } from './place';
import type { SmithyPlace } from './smithy';

/** Find a spot the player can really stand where the reticle rests on `object`, as `sees` says. */
function standBefore({ player, cameraRig }: Pick<Host, 'player' | 'cameraRig'>, object: THREE.Object3D, floorAt: (x: number, z: number) => number | null, sees: () => boolean): boolean {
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
}

/** Before one of the smithy's own things. */
export const standAtStation = (eyes: Pick<Host, 'player' | 'cameraRig'>, { world, targetFrom }: SmithyPlace['internals'], id: InteractableId): boolean => {
  const entry = world.interactables.find((item) => item.id === id);
  return !!entry && standBefore(eyes, entry.object, (x, z) => (isBlocked(x, z, world.colliders, world.walkBounds) ? null : 0),
    () => targetFrom(eyes.cameraRig.camera) === id);
};

/** Before a Journey's fixture (`item:12`, `cot`) in the place the player is in. */
export const standAtFixture = (eyes: Pick<Host, 'player' | 'cameraRig'>, journey: Journey, place: PlaceId, id: string): boolean => {
  const fixture = journey.fixtures(place).find((one) => one.id === id);
  if (!fixture) return false;
  const walk = journey.walk(place);
  return standBefore(eyes, fixture.object, (x, z) => {
    const y = walk.floorAt(x, z, eyes.player.y);
    return y === null || walk.blocked(x, z, y, WORLD.eyeHeightM) ? null : y;
  }, () => {
    journey.runner.pose({ dtS: 0, timeS: 0, active: false }, place);
    return journey.runner.aimed()?.id === id;
  });
};

export function installDebugHook(engine: Engine) {
  const { input, player, state, clearSave, probeBar, journey } = engine.internals;

  /** Puts the player somewhere in the place they are in. */
  const put = (at: Partial<Stance>) => void Object.assign(player, at);

  Object.assign(window, {
    __ev: {
      state, put,
      standAt: (id: InteractableId) => standAtStation(engine.internals, engine.internals, id),
      standAtFixture: (id: string) => journey !== null && standAtFixture(engine.internals, journey, state().place, id),
      fixtures: () => journey?.fixtures(state().place).map((one) => ({ id: one.id, prompt: one.prompt() })) ?? [],
      items: () => journey?.items.all() ?? [],
      enter: () => input.forceActive(true), leave: () => input.forceActive(false), clearSave, probeBar,
    },
  });
}
