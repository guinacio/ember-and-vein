/**
 * The mine's own scene (track M, docs/02 §6.2): real darkness, the end of the old adit, and the lights there are. Their
 * number never changes, so no shader is compiled while playing. The rock is drawn by its view.
 */
import * as THREE from 'three';
import type { PlaceId } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import { buildAdit } from '../adit';

export { createLampModel, type LampModel } from './lamp';
export { compassLook, foundTool, IN_HAND } from './tools';
export { createFittings, feetOf, type Fittings } from './fittings';
export { createMineAir, type MineAir } from './air';
export { createVeil, type Veil } from './veil';

const DARK = 0x050506;
const SMOKE = 0x2b2723;

export function createMineScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.name = 'mine';
  scene.background = new THREE.Color(DARK);
  scene.fog = new THREE.Fog(DARK, 5, 20);
  scene.add(new THREE.HemisphereLight(0x5b6675, 0x241d17, 0.16), buildAdit());
  // Daylight comes round the bend from the mouth, and is gone by the bare face.
  const [cornerX, cornerZ] = SITE.adit.line[1]!;
  const day = new THREE.PointLight(0xb9cbe2, 9, 5.2, 1.5);
  day.name = 'mine:day';
  day.position.set(cornerX - 0.3, 1.5, cornerZ);
  scene.add(day);
  return scene;
}

/** Smoke fills the air: the far end goes first, and what is left of the view is brown. */
export function setSmoke(scene: THREE.Scene, smoke01: number): void {
  if (!(scene.fog instanceof THREE.Fog) || !(scene.background instanceof THREE.Color)) return;
  scene.fog.color.setHex(DARK).lerp(smoky, smoke01 * 0.6);
  scene.background.copy(scene.fog.color);
  scene.fog.near = 5 - 4.6 * smoke01;
  scene.fog.far = 20 - 15 * smoke01;
}
const smoky = new THREE.Color(SMOKE);

/** Their number is fixed: one more in the smithy's scene, four in the mine's. */
export interface MineLights {
  /** The lamp's flame, in either scene. In the mine it throws shadows; the smithy's scene has its two already. */
  readonly lamp: Readonly<Record<PlaceId, THREE.PointLight>>;
  /** What eyes used to the dark still see of the nearest rock. */
  readonly eyes: THREE.PointLight;
  /** A fire at the face. */
  readonly fire: THREE.PointLight;
}

export function addMineLights(scenes: Readonly<Record<PlaceId, THREE.Scene>>): MineLights {
  const light = (scene: THREE.Scene, name: string, colour: number, far: number, decay: number) => {
    const made = new THREE.PointLight(colour, 0, far, decay);
    made.name = `mine:${name}`;
    scene.add(made);
    return made;
  };
  const flame = (scene: THREE.Scene) => light(scene, 'lamp', 0xffd8ae, 12, 1.05);
  const lamp = { smithy: flame(scenes.smithy), mine: flame(scenes.mine) };
  const { shadow } = lamp.mine;
  lamp.mine.castShadow = true;
  shadow.mapSize.set(512, 512);
  // Its far end is the light's own reach: three sets it so.
  shadow.camera.near = 0.06;
  shadow.bias = -0.004;
  shadow.normalBias = 0.012;
  shadow.radius = 2.5;
  return { lamp, eyes: light(scenes.mine, 'eyes', 0x8fa0b4, 3.4, 1.2), fire: light(scenes.mine, 'fire', 0xff7a30, 9, 1.7) };
}
