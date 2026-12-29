/** Putting small props together: parts in one or two materials become one mesh for each. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Part = readonly [geometry: THREE.BufferGeometry, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number];

/** The parts as one shape, each at its own place and turn. */
export function joined(...parts: Part[]): THREE.BufferGeometry {
  const placed = parts.map(([geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const own = geometry.index ? geometry.toNonIndexed() : geometry;
    own.deleteAttribute('uv');
    return own.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  });
  const all = mergeGeometries(placed);
  if (!all) throw new Error('These shapes do not go together');
  for (const one of placed) one.dispose();
  return all;
}

export function shadowed(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A part that shadows fall on, and that throws none since the part it lies on does. A shadow costs up to six draw calls. */
export function shaded(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = shadowed(geometry, material);
  mesh.castShadow = false;
  return mesh;
}

export const IRON = { color: 0x5b5855, roughness: 0.52, metalness: 0.72 } as const;
export const WORN_IRON = { color: 0x8d8983, roughness: 0.34, metalness: 0.85 } as const;
export const ASH_WOOD = { color: 0x8a6c49, roughness: 0.72, metalness: 0 } as const;
export const standard = (look: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(look);
