/** Fewer draws: the still parts of a thing that share a material become one mesh (docs/07 §11). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One mesh for each material, in the frame of `parts`' common parent. The parts are used up. */
export function merged(parts: readonly THREE.Object3D[], casts = true): THREE.Group {
  const root = new THREE.Group().add(...parts);
  root.updateMatrixWorld(true);
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const list = by.get(part.material as THREE.Material) ?? [];
    list.push((part.geometry as THREE.BufferGeometry).applyMatrix4(part.matrixWorld));
    by.set(part.material as THREE.Material, list);
  });
  const out = new THREE.Group();
  for (const [material, geometries] of by) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    out.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
  return out;
}
