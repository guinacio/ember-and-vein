/** From the rock as it is drawn to the rock as the core has it (`RockChunk.rest`), and back. */
import * as THREE from 'three';
import { ROCK, type RockChunk, type Vec3 } from '../../contracts/rock';

const [a, b, c, at, share] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

type Shape = Pick<RockChunk, 'positions' | 'rest' | 'outline'> & Partial<Pick<RockChunk, 'seen' | 'key'>>;
/** What a wall or a loose block is drawn from; a heap from nothing the core has. */
const shapeOf = ({ userData }: THREE.Object3D) => (userData.chunk ?? userData.shape) as Shape | undefined;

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
  const shape = shapeOf(object);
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

/** A true place may have lost this much of the rock before it, or lie this far beside the face (m). */
const WORN_M = 0.03, BESIDE_01 = -0.02;
/** A face that `into` hardly leads into is another one, round the corner. */
const LEADS_IN = -0.5;
/** A triangle belongs to the chunk its middle lies in, and reaches out of it by less than this (m). */
const SPILLS_M = 0.5;

/**
 * Where a true place on this wall or loose block is drawn: what `truly` told, the other way round. `into`: the rock lies
 * that way. A line through the place would not do, for what stands before it in a narrow cut is met first. Null: it is not
 * on what is seen of this one.
 */
export function drawnAt(object: THREE.Object3D, place: Vec3, into: Vec3): THREE.Vector3 | null {
  const shape = shapeOf(object);
  if (!shape || shape.key?.some((k, i) => place[i]! < k * ROCK.chunkM - SPILLS_M || place[i]! > (k + 1) * ROCK.chunkM + SPILLS_M)) return null;
  const { positions, rest } = shape, count = (shape.seen ?? rest.length / 9) * 9;
  const own = object.worldToLocal(at.fromArray(place)), way = new THREE.Vector3().fromArray(into).applyQuaternion(object.quaternion.clone().invert());
  const { x, y, z } = own, normal = new THREE.Vector3(), found = new THREE.Vector3();
  let best = -1, least = Infinity;
  for (let t = 0; t < count; t += 9) {
    if (Math.min(rest[t]!, rest[t + 3]!, rest[t + 6]!) > x + WORN_M || Math.max(rest[t]!, rest[t + 3]!, rest[t + 6]!) < x - WORN_M) continue;
    if (Math.min(rest[t + 1]!, rest[t + 4]!, rest[t + 7]!) > y + WORN_M || Math.max(rest[t + 1]!, rest[t + 4]!, rest[t + 7]!) < y - WORN_M) continue;
    if (Math.min(rest[t + 2]!, rest[t + 5]!, rest[t + 8]!) > z + WORN_M || Math.max(rest[t + 2]!, rest[t + 5]!, rest[t + 8]!) < z - WORN_M) continue;
    a.fromArray(rest, t);
    b.fromArray(rest, t + 3);
    c.fromArray(rest, t + 6);
    normal.crossVectors(b.sub(a), c.sub(a));
    const size = normal.length();
    if (size < 1e-9 || normal.divideScalar(size).dot(way) > LEADS_IN) continue;
    const offM = Math.abs(normal.dot(found.copy(own).sub(a)));
    // Of two that lie in one plane the larger: the sides that run back into the rock are for the core a mere rim of the face.
    const worth = offM - size * 1e-3;
    if (offM > WORN_M || worth >= least || !THREE.Triangle.getBarycoord(own, a, b.add(a), c.add(a), share) || Math.min(share.x, share.y, share.z) < BESIDE_01) continue;
    [best, least] = [t, worth];
  }
  if (best < 0) return null;
  THREE.Triangle.getBarycoord(own, a.fromArray(rest, best), b.fromArray(rest, best + 3), c.fromArray(rest, best + 6), share);
  found.set(0, 0, 0).addScaledVector(a.fromArray(positions, best), share.x).addScaledVector(b.fromArray(positions, best + 3), share.y).addScaledVector(c.fromArray(positions, best + 6), share.z);
  return object.localToWorld(found);
}
