/** The mine's own scene (track M, docs/02 §6): dark, with the end of the old adit in it. The rock is drawn by its view. */
import * as THREE from 'three';
import { buildAdit } from '../adit';

export function createMineScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.name = 'mine';
  scene.background = new THREE.Color(0x040404);
  scene.fog = new THREE.Fog(0x040404, 4, 18);
  // The nearest rock always keeps enough shape to walk by.
  scene.add(new THREE.HemisphereLight(0x4a5260, 0x1c1814, 0.35), buildAdit());
  return scene;
}
