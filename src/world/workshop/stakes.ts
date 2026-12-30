/** Four stakes and a cord round them: where in the yard a build goes, while nothing of it is there. */
import { BoxGeometry, BufferGeometry, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { FloorBox } from '../../contracts/world';
import { joined, type Part } from '../mine/build';

const STAKE_M = 0.42, CORD_Y = 0.32;

/** Marks out that ground, or none. */
export function createStakes(into: Object3D): (ground: Readonly<FloorBox> | null) => void {
  const mesh = new Mesh<BufferGeometry, MeshStandardMaterial>(new BufferGeometry(), new MeshStandardMaterial({ color: 0xd8c49a, roughness: 0.95 }));
  mesh.name = 'stakes';
  mesh.visible = false;
  mesh.receiveShadow = true;
  into.add(mesh);
  let marked = '';
  return (ground) => {
    mesh.visible = ground !== null;
    if (!ground || marked === JSON.stringify(ground)) return;
    marked = JSON.stringify(ground);
    const { minX, maxX, minZ, maxZ } = ground, xs = [minX, maxX], zs = [minZ, maxZ];
    mesh.geometry.dispose();
    mesh.geometry = joined(
      ...xs.flatMap((x) => zs.map((z): Part => [new BoxGeometry(0.034, STAKE_M, 0.034), x, STAKE_M / 2 - 0.03, z])),
      ...zs.map((z): Part => [new BoxGeometry(maxX - minX, 0.009, 0.009), (minX + maxX) / 2, CORD_Y, z]),
      ...xs.map((x): Part => [new BoxGeometry(0.009, 0.009, maxZ - minZ), x, CORD_Y, (minZ + maxZ) / 2]),
    );
  };
}
