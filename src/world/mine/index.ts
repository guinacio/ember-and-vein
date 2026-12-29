/**
 * The mine's own scene (track M, docs/02 §6.2): real darkness, the end of the old adit, and the lights there are. Their
 * number never changes, so no shader is compiled while playing. The rock is drawn by its view.
 */
import * as THREE from 'three';
import type { PlaceId } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import { buildAdit } from '../adit';
import { mulberry32, range } from '../rng';

export { createLampModel, type LampModel } from './lamp';
export { compassLook, foundTool, IN_HAND } from './tools';
export { createFittings, feetOf, type Fittings } from './fittings';
export { createMineAir, type MineAir } from './air';
export { createVeil, type Veil } from './veil';

const DARK = 0x050506;
const SMOKE = 0x2b2723;
/** The daylight that comes round the bend. */
const DAY_CD = 9;

export function createMineScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.name = 'mine';
  scene.background = new THREE.Color(DARK);
  scene.fog = new THREE.Fog(DARK, 5, 20);
  scene.add(new THREE.HemisphereLight(0x5b6675, 0x241d17, 0.16), buildAdit());
  // Daylight comes round the bend from the mouth, and is gone by the bare face.
  const [cornerX, cornerZ] = SITE.adit.line[1]!;
  const day = new THREE.PointLight(0xb9cbe2, DAY_CD, 5.2, 1.5);
  day.name = 'mine:day';
  day.position.set(cornerX - 0.3, 1.5, cornerZ);
  scene.add(day, outdoors());
  return scene;
}

/** What a painter would put behind the mouth, for whoever looks back round the bend: sky, hills, wood and meadow. */
const VIEW: readonly (readonly [y: number, colour: readonly [number, number, number]])[] = [
  [3.4, [0.13, 0.19, 0.29]], [1.7, [0.3, 0.33, 0.36]], [1.58, [0.05, 0.07, 0.09]], [1.5, [0.03, 0.04, 0.03]], [1.3, [0.05, 0.055, 0.026]], [1.18, [0.075, 0.07, 0.026]], [1.08, [0.055, 0.056, 0.024]], [0.97, [0.085, 0.076, 0.028]], [0.84, [0.06, 0.06, 0.022]],
  [0.7, [0.09, 0.076, 0.028]], [0.52, [0.06, 0.06, 0.022]], [0.3, [0.085, 0.076, 0.028]], [0, [0.07, 0.068, 0.024]], [-0.4, [0.08, 0.075, 0.026]],
];
const WOOD_ROW = 3;
function outdoors(): THREE.Mesh {
  const [mouthX, mouthZ] = SITE.adit.line[0]!, across = 9, geometry = new THREE.PlaneGeometry(6, 1, across, VIEW.length - 1);
  const at = geometry.getAttribute('position'), colour = new Float32Array(at.count * 3), rng = mulberry32(77);
  for (let i = 0; i < at.count; i++) {
    const row = Math.floor(i / (across + 1)), [y, rgb] = VIEW[row]!, land = row >= WOOD_ROW;
    // The wood's edge goes up and down, and no two patches of grass are as dry.
    at.setY(i, y + (row === WOOD_ROW ? range(rng, -0.05, 0.07) : land && row < VIEW.length - 1 ? range(rng, -0.03, 0.03) : 0));
    const dry = land ? range(rng, -0.4, 0.5) : 0;
    colour.set([rgb[0] * (1 + dry), rgb[1] * (1 + 0.5 * dry), rgb[2] * (1 + 0.3 * dry)], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.computeBoundingSphere();
  const view = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  view.name = 'mine:outdoors';
  view.rotation.y = Math.PI / 2;
  view.position.set(mouthX - 1.6, 0, mouthZ);
  return view;
}

/** Whether it is day at the mouth, 0..1. A little of the night's light is always there. */
export function setDay(scene: THREE.Scene, day01: number): void {
  const left = 0.1 + 0.9 * day01, light = scene.getObjectByName('mine:day'), view = scene.getObjectByName('mine:outdoors');
  if (light instanceof THREE.PointLight) light.intensity = DAY_CD * left;
  if (view instanceof THREE.Mesh) (view.material as THREE.MeshBasicMaterial).color.setScalar(left);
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
