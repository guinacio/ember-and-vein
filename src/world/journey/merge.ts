/** Fewer draws: the still parts of a thing that share a material become one mesh (docs/07 §11). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The colour of a part's stuff, in its points: parts of several stuffs can then share a material that takes `vertexColors`. */
export function painted(geometry: THREE.BufferGeometry, colour: THREE.Color): THREE.BufferGeometry {
  const colours = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colours.length; i += 3) colour.toArray(colours, i);
  return geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}

const STILL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
/** One draw for all of a thing that never moves: its parts keep their colours, their points' own if they have any, and nothing else of their materials. */
export function still(parts: readonly THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[], casts = true): THREE.Group {
  return merged(parts.map((part) => {
    if (!part.geometry.hasAttribute('color')) painted(part.geometry, part.material.color);
    return Object.assign(part, { material: STILL });
  }), casts);
}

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
