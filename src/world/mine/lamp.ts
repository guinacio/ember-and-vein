/** The lamp (docs/02 §6.2): an old iron miner's lamp with an open flame behind four rods. Its flame tells of the air. */
import * as THREE from 'three';
import { byFlame } from '../../render';
import { joined, shadowed, standard } from './build';

export interface LampModel {
  /** Its origin is the middle of the foot. It hangs from `HOOK_Y`. */
  readonly object: THREE.Group;
  /** `height01`: 0 out, 1 a tall steady flame. `sooty01`: orange and dull rather than bright. */
  setFlame(height01: number, sooty01: number, timeS: number): void;
}

/** Heights in the lamp (m): the ring it hangs by, and the middle of its flame. */
export const HOOK_Y = 0.27;
export const FLAME_Y = 0.115;

const bright = new THREE.Color(4.2, 2.3, 0.75), sooty = new THREE.Color(1.9, 0.62, 0.12);

export function createLampModel(): LampModel {
  const object = new THREE.Group();
  object.name = 'lamp';
  const rod = () => new THREE.CylinderGeometry(0.0022, 0.0022, 0.11, 5);
  const iron = shadowed(joined(
    [new THREE.CylinderGeometry(0.04, 0.046, 0.058, 16), 0, 0.029],
    [new THREE.CylinderGeometry(0.03, 0.04, 0.012, 16), 0, 0.064],
    [new THREE.CylinderGeometry(0.008, 0.01, 0.02, 8), 0, 0.078],
    ...[0, 1, 2, 3].map((i) => [rod(), 0.036 * Math.cos(i * 1.571 + 0.785), 0.123, 0.036 * Math.sin(i * 1.571 + 0.785)] as const),
    [new THREE.ConeGeometry(0.047, 0.032, 16, 1, true), 0, 0.194],
    [new THREE.TorusGeometry(0.036, 0.0028, 6, 18), 0, 0.232],
  ), byFlame(standard({ color: 0x3c3835, roughness: 0.55, metalness: 0.6, side: THREE.DoubleSide })));
  // The flame stands in the middle of it: its own iron would only shade the lamp's light.
  iron.castShadow = false;
  const drop = new THREE.LatheGeometry([[0, 0], [0.0062, 0.006], [0.0078, 0.014], [0.0054, 0.028], [0.0022, 0.042], [0, 0.052]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const flame = new THREE.Mesh(drop, new THREE.MeshBasicMaterial({ color: bright }));
  flame.name = 'flame';
  flame.position.y = 0.086;
  object.add(iron, flame);
  return {
    object,
    setFlame(height01, sooty01, timeS) {
      flame.visible = height01 > 0.01;
      const flutter = Math.sin(timeS * 11.3) * 0.5 + Math.sin(timeS * 23.7 + 1.3) * 0.3;
      flame.scale.set(0.75 + 0.3 * height01, height01 * (1 + flutter * (0.05 + 0.2 * sooty01)), 0.75 + 0.3 * height01);
      flame.rotation.z = flutter * (0.04 + 0.12 * sooty01);
      flame.material.color.copy(bright).lerp(sooty, sooty01);
    },
  };
}
