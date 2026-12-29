/**
 * The old adit between the hillside and the bend (`SITE.adit`). Both scenes build it, exactly alike, so that walking
 * round the bend changes the scene unseen. It is the lead's: neither the yard nor the mine changes it alone.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SITE } from '../contracts/site';

const SET_EVERY_M = 1.5;

export function buildAdit(): THREE.Group {
  const { line, widthM, heightM, floorY, linedToX } = SITE.adit;
  const group = new THREE.Group();
  group.name = 'adit';
  const whole = line.map(([x, z]) => new THREE.Vector2(x, z)), path = whole.filter(({ x }) => x <= linedToX);
  /** Corners of the floor to the left and right of each point, mitred where the line turns. */
  const sides = path.map((p, i) => {
    const before = i > 0 ? p.clone().sub(path[i - 1]!).normalize() : null;
    const after = i < whole.length - 1 ? whole[i + 1]!.clone().sub(p).normalize() : null;
    const along = (before ?? after!).clone().add(after ?? before!).normalize();
    const reach = widthM / 2 / Math.max(0.5, along.dot(before ?? after!));
    return [p.clone().add(new THREE.Vector2(along.y, -along.x).multiplyScalar(reach)), p.clone().add(new THREE.Vector2(-along.y, along.x).multiplyScalar(reach))] as const;
  });
  const positions: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    for (const p of [a, b, c, a, c, d]) positions.push(p.x, p.y, p.z);
  };
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  const top = floorY + heightM;
  for (let i = 1; i < path.length; i++) {
    const [l0, r0] = sides[i - 1]!, [l1, r1] = sides[i]!;
    quad(at(l0, floorY), at(r0, floorY), at(r1, floorY), at(l1, floorY));
    quad(at(l0, top), at(l1, top), at(r1, top), at(r0, top));
    quad(at(l0, floorY), at(l1, floorY), at(l1, top), at(l0, top));
    quad(at(r0, floorY), at(r0, top), at(r1, top), at(r1, floorY));
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shell.computeVertexNormals();
  const stone = new THREE.MeshStandardMaterial({ color: 0x4d4a45, roughness: 0.95, side: THREE.DoubleSide });
  const lining = new THREE.Mesh(shell, stone);
  lining.receiveShadow = true;
  group.add(lining);

  // Timber sets, so that the depth can be read. One mesh: the smithy draws them through its wall too.
  const post = new THREE.BoxGeometry(0.14, heightM, 0.14), cap = new THREE.BoxGeometry(0.14, 0.14, widthM);
  const timbers: THREE.BufferGeometry[] = [];
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1]!, leg = path[i]!.clone().sub(from);
    const yaw = -Math.atan2(leg.y, leg.x);
    for (let s = SET_EVERY_M / 2; s < leg.length(); s += SET_EVERY_M) {
      const set = new THREE.Matrix4().makeRotationY(yaw).setPosition(from.x + (leg.x * s) / leg.length(), floorY, from.y + (leg.y * s) / leg.length());
      const stand = (timber: THREE.BoxGeometry, y: number, z: number) => void timbers.push(timber.clone().translate(0, y, z).applyMatrix4(set));
      for (const side of [-1, 1]) stand(post, heightM / 2, side * (widthM / 2 - 0.07));
      stand(cap, heightM - 0.07, 0);
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(timbers), new THREE.MeshStandardMaterial({ color: 0x4f3d2a, roughness: 0.9 })));
  return group;
}
