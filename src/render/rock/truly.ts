/** From the rock as it is drawn back to the rock as the core has it (`RockChunk.rest`). */
import * as THREE from 'three';
import type { RockChunk } from '../../contracts/rock';

const [a, b, c, at, share] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

export interface TruePlace {
  /** On the flat face of the block that is seen there. */
  at: THREE.Vector3;
  /** Of that face. */
  normal: THREE.Vector3;
  /** How far it is to the nearest crack round the face (m). */
  crackM: number;
}

/** What the core has where a ray meets a wall or a loose block, or null for what is drawn as it is. */
export function truly({ object, faceIndex, point }: THREE.Intersection): TruePlace | null {
  const shape = (object.userData.chunk ?? object.userData.shape) as Pick<RockChunk, 'positions' | 'rest' | 'outline'> | undefined;
  if (!shape || faceIndex == null) return null;
  const { positions, rest, outline } = shape;
  const corners = (from: Float32Array) => [a.fromArray(from, faceIndex * 9), b.fromArray(from, faceIndex * 9 + 3), c.fromArray(from, faceIndex * 9 + 6)] as const;
  if (!THREE.Triangle.getBarycoord(object.worldToLocal(at.copy(point)), ...corners(positions), share)) return null;
  corners(rest);
  return {
    at: object.localToWorld(new THREE.Vector3().addScaledVector(a, share.x).addScaledVector(b, share.y).addScaledVector(c, share.z)),
    crackM: share.x * outline[faceIndex * 3]! + share.y * outline[faceIndex * 3 + 1]! + share.z * outline[faceIndex * 3 + 2]!,
    normal: new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).normalize().applyQuaternion(object.quaternion),
  };
}
