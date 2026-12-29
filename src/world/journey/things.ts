/**
 * The found tools by their outlines (docs/02 §1): a hammer, a saw or an axe must be known on a dark wall. Lengths in metres.
 * x is along the tool, and the end it hangs by is at +x: the head, or the handle of a saw or a chisel.
 */
import * as THREE from 'three';
import { merged, painted } from './merge';

/** A box may be wider or narrower at its +x end, as a blade is. */
type Shape = readonly ['box', l: number, h: number, w: number, x: number, z: number, turn?: number, endW?: number] | readonly ['rod', radius: number, length: number, x: number, z: number, along?: 'x' | 'y' | 'z'];
interface Part {
  of: 'wood' | 'iron' | 'leather';
  shape: Shape;
}
const wood = (...shape: Shape): Part => ({ of: 'wood', shape });
const iron = (...shape: Shape): Part => ({ of: 'iron', shape });

const THINGS: Readonly<Record<string, readonly Part[]>> = {
  hammer: [wood('rod', 0.013, 0.3, 0, 0), iron('box', 0.035, 0.035, 0.11, 0.15, 0)],
  sledge: [wood('rod', 0.017, 0.82, 0, 0), iron('box', 0.07, 0.07, 0.17, 0.41, 0)],
  pryBar: [iron('rod', 0.013, 1.1, 0, 0), iron('box', 0.09, 0.012, 0.034, 0.57, 0.02, 0.5)],
  axe: [wood('rod', 0.015, 0.68, 0, 0), iron('box', 0.055, 0.032, 0.08, 0.3, 0.01), iron('box', 0.09, 0.014, 0.055, 0.3, 0.09, -Math.PI / 2, 0.14)],
  woodSaw: [iron('box', 0.6, 0.004, 0.045, -0.05, 0, 0, 0.1), wood('box', 0.13, 0.025, 0.12, 0.31, 0)],
  woodChisel: [wood('rod', 0.014, 0.12, 0.08, 0), iron('box', 0.14, 0.006, 0.022, -0.05, 0)],
  drawknife: [iron('box', 0.24, 0.005, 0.03, 0, 0), wood('rod', 0.013, 0.11, -0.13, 0.05, 'z'), wood('rod', 0.013, 0.11, 0.13, 0.05, 'z')],
  waterFlask: [{ of: 'leather', shape: ['rod', 0.07, 0.07, 0, 0, 'y'] }, { of: 'wood', shape: ['rod', 0.014, 0.05, 0.08, 0] }],
  hardy: [iron('box', 0.05, 0.03, 0.05, 0, 0), iron('box', 0.02, 0.03, 0.024, 0.035, 0)],
  eyePunch: [iron('rod', 0.012, 0.22, 0, 0)],
  drift: [iron('rod', 0.016, 0.16, -0.02, 0), iron('rod', 0.008, 0.07, 0.09, 0)],
  nailPlate: [iron('box', 0.26, 0.012, 0.045, 0, 0)],
  brickMould: [wood('box', 0.27, 0.08, 0.016, 0, 0.065), wood('box', 0.27, 0.08, 0.016, 0, -0.065), wood('box', 0.016, 0.08, 0.12, 0.12, 0), wood('box', 0.016, 0.08, 0.12, -0.12, 0)],
  graver: [wood('rod', 0.012, 0.05, -0.05, 0), iron('rod', 0.003, 0.08, 0.02, 0)],
  touchmarkBlank: [iron('box', 0.09, 0.014, 0.014, 0, 0)],
};
const COLOURS: Readonly<Record<Part['of'], THREE.Color>> = { wood: new THREE.Color(0x5e4730), iron: new THREE.Color(0x4c4a47), leather: new THREE.Color(0x4a3222) };

/** Lying flat, the middle of its underside at the origin. Null: not one of these. It owns everything in it. */
export function thingLook(thing: string): THREE.Object3D | null {
  const parts = Object.hasOwn(THINGS, thing) ? THINGS[thing]! : null;
  if (!parts) return null;
  const meshes: THREE.Mesh[] = [];
  // A score of these hang and lie about, so each is one draw: its stuffs are colours, and it casts no shadow.
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.3 });
  let lowest = 0;
  for (const { of, shape } of parts) {
    let mesh: THREE.Mesh, halfH: number;
    if (shape[0] === 'box') {
      const [, l, h, w, x, z, turn = 0, endW = w] = shape;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(l, h, 1), material);
      const at = mesh.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) * (at.getX(i) > 0 ? endW : w));
      mesh.position.set(x, 0, z);
      mesh.rotation.y = turn;
      halfH = h / 2;
    } else {
      const [, radius, length, x, z, along = 'x'] = shape;
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material);
      mesh.position.set(x, 0, z);
      if (along === 'x') mesh.rotation.z = Math.PI / 2;
      if (along === 'z') mesh.rotation.x = Math.PI / 2;
      halfH = along === 'y' ? length / 2 : radius;
    }
    painted(mesh.geometry, COLOURS[of]);
    lowest = Math.max(lowest, halfH);
    meshes.push(mesh);
  }
  for (const mesh of meshes) mesh.position.y = lowest;
  return merged(meshes, false);
}
