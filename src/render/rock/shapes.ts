/** Triangles for the rock's shader: what the core reports, made ready to draw, and heaps, which the core gives no shape for. */
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { RockChunk } from '../../contracts/rock';
import { PLANES, ROCK } from '../../contracts/rock';
import { STUFF } from '../../contracts/stuff';
import { layerRow, stuffRow } from './grounds';
import { EDGE_FAR_M } from './material';
import { hashes } from './noise';

export type Buffers = Pick<RockChunk, 'positions' | 'normals' | 'ground' | 'planes'> & Partial<Pick<RockChunk, 'blocks' | 'rest' | 'outline' | 'gapes'>>;

/**
 * What the shader reads of each corner beside its ground: how far it lies from the outline of its block's face and how far
 * it stands out of the true face, both as shares of `EDGE_FAR_M`, then how far the
 * crack there gapes, and the kind of plane with a tone of the block's own above it.
 * Rock that names no outline has no joints to show.
 */
export function edges({ positions: p, planes, blocks, rest, outline, gapes }: Buffers): Uint16Array {
  const out = new Uint16Array(planes.length * 12), full = 65535 / EDGE_FAR_M;
  for (let v = 0; v < planes.length * 3; v++) {
    const t = Math.floor(v / 3), i = v * 3, o = v * 4;
    out[o] = outline ? Math.min(65535, outline[v]! * full) : 65535;
    if (rest) out[o + 1] = Math.min(65535, Math.hypot(p[i]! - rest[i]!, p[i + 1]! - rest[i + 1]!, p[i + 2]! - rest[i + 2]!) * full);
    out[o + 2] = (gapes?.[v] ?? 0) * 257;
    out[o + 3] = planes[t]! + 8 * (blocks ? Math.imul(blocks[t]!, 0x9e3779b1) >>> 27 : 16);
  }
  return out;
}

/** `rowOf` turns a layer index of the core into a row of the look table. `restAt`: where the middle of a loose piece came from. */
export function rockGeometry(buffers: Buffers, rowOf: readonly number[], restAt?: readonly [number, number, number]): BufferGeometry {
  const { positions, ground } = buffers;
  const made = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  made.setAttribute('position', position);
  made.setAttribute('normal', new BufferAttribute(buffers.normals, 3));
  const looks = new Uint8Array(ground);
  for (let i = 0; i < looks.length; i += 4) looks[i] = rowOf[looks[i]!] ?? layerRow('');
  made.setAttribute('ground', new BufferAttribute(looks, 4));
  made.setAttribute('edge', new BufferAttribute(edges(buffers), 4, true));
  // The pattern lies on the rock as it is drawn, so that no side is smeared. A wall reads the one buffer twice.
  made.setAttribute('rest', restAt ? new BufferAttribute(positions.map((v, i) => v + restAt[i % 3]!), 3) : position);
  return made;
}

const BROKEN = PLANES.indexOf('broken');

/** A heap at its natural slope, the cone it is walked on as, of stones of what is in it. Its middle is on the ground. */
export function heapBuffers(kg: Readonly<Record<string, number>>, seed: number): Buffers {
  const random = hashes(seed * 7919 + 17);
  const stuffs = Object.entries(kg).filter(([, mass]) => mass > 0);
  const volume = (mass: number, stuff: string) => mass / (STUFF[stuff]?.heapDensity ?? 1500);
  const total = stuffs.reduce((sum, [stuff, mass]) => sum + volume(mass, stuff), 0);
  const r = Math.cbrt((3 * total) / (Math.PI * ROCK.heapSlope)), h = ROCK.heapSlope * r;
  const pick = (at: number) => {
    let left = at * total;
    for (const [stuff, mass] of stuffs) if ((left -= volume(mass, stuff)) <= 0) return stuff;
    return stuffs[0]?.[0] ?? 'rubble';
  };
  const count = Math.round(Math.min(44, 9 + total * 1400));
  const positions = new Float32Array(count * 180), normals = new Float32Array(count * 180);
  const ground = new Uint8Array(count * 240);
  const stone = new IcosahedronGeometry(1, 0).getAttribute('position');
  const matrix = new Matrix4(), turn = new Quaternion(), at = new Vector3(), size = new Vector3(), v = [new Vector3(), new Vector3(), new Vector3()] as const;
  const normal = new Vector3(), side = new Vector3();
  for (let i = 0; i < count; i++) {
    // From the middle outwards, big ones at the foot, each sunk in the slope until no more than its back stands out.
    const out01 = Math.sqrt((i + 0.5) / count), angle = i * 2.39996 + random();
    const big = r * (0.2 + 0.2 * random()) * (1 + 0.25 * out01) * (count < 14 ? 1.35 : 1);
    size.set(big, big * (0.6 + 0.3 * random()), big * (0.7 + 0.4 * random()));
    at.set(Math.cos(angle) * out01 * (r - big * 0.5), 0, Math.sin(angle) * out01 * (r - big * 0.5));
    at.y = Math.max(0, h * (1 - out01) - size.y * 0.7);
    turn.setFromAxisAngle(normal.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * 6.28);
    matrix.compose(at, turn, size);
    const row = stuffRow(pick(random()));
    const bumps = Array.from({ length: 12 }, () => 0.78 + 0.4 * random());
    for (let t = 0; t < 20; t++) {
      const o = i * 60 + t * 3;
      for (let k = 0; k < 3; k++) {
        v[k]!.fromBufferAttribute(stone, t * 3 + k);
        // The same corner of the stone gets the same bump in every face that meets there.
        const corner = Math.abs(Math.round(v[k]!.x * 97 + v[k]!.y * 57 + v[k]!.z * 31)) % 12;
        v[k]!.multiplyScalar(bumps[corner]!).applyMatrix4(matrix);
        v[k]!.y = Math.max(0, v[k]!.y);
        v[k]!.toArray(positions, (o + k) * 3);
        ground[(o + k) * 4] = row;
      }
      normal.subVectors(v[1], v[0]).cross(side.subVectors(v[2], v[0]));
      if (normal.lengthSq() < 1e-14) normal.set(0, -1, 0);
      normal.normalize();
      // Half way between the flat face and a round stone: worn, not cut like a gem.
      for (let k = 0; k < 3; k++) side.subVectors(v[k]!, at).normalize().multiplyScalar(1.5).add(normal).normalize().toArray(normals, (o + k) * 3);
    }
  }
  return { positions, normals, ground, planes: new Uint8Array(count * 20).fill(BROKEN) };
}

/** Rows of the look table as themselves, for what is not a layer of the core. */
export const OWN_ROWS: readonly number[] = Array.from({ length: 64 }, (_, i) => i);
