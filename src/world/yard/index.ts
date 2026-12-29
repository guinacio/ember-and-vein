/** The yard outside the smithy's door (track W, docs/02 §5): so far level ground, and a plain hillside with the adit in it. */
import * as THREE from 'three';
import { SITE } from '../../contracts/site';
import type { FloorBox } from '../../contracts/world';
import { buildAdit } from '../adit';

export interface Yard {
  /** What nobody walks through. */
  readonly colliders: readonly FloorBox[];
}

export function createYard(scene: THREE.Scene): Yard {
  const { yard, bog, hill, adit } = SITE;
  const group = new THREE.Group();
  group.name = 'yard';
  const box = (min: [number, number, number], max: [number, number, number], material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]), material);
    mesh.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const grass = new THREE.MeshStandardMaterial({ color: 0x3f4a33, roughness: 1 });
  // Level ground all round the bog cut, whose bank the hill's data makes.
  const under = -0.3;
  for (const part of [
    { ...yard, maxZ: bog.minZ }, { ...yard, minZ: bog.maxZ },
    { minX: yard.minX, maxX: bog.minX, minZ: bog.minZ, maxZ: bog.maxZ }, { minX: bog.maxX, maxX: yard.maxX, minZ: bog.minZ, maxZ: bog.maxZ },
  ]) box([part.minX, under, part.minZ], [part.maxX, -0.001, part.maxZ], grass);

  const face = new THREE.MeshStandardMaterial({ color: 0x55564e, roughness: 1 });
  const [mouthX, mouthZ] = adit.line[0]!;
  const [from, to] = [mouthZ - adit.widthM / 2, mouthZ + adit.widthM / 2];
  const back = mouthX + 0.6;
  box([mouthX, 0, hill.minZ], [back, hill.maxY, from], face);
  box([mouthX, 0, to], [back, hill.maxY, hill.maxZ], face);
  box([mouthX, adit.floorY + adit.heightM, from], [back, hill.maxY, to], face);
  group.add(buildAdit());
  scene.add(group);
  return { colliders: [] };
}
