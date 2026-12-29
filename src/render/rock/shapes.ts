/** Triangles for the rock's shader: what the core reports, made ready to draw, and heaps, which the core gives no shape for. */
import { BufferAttribute, BufferGeometry, ConeGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { RockChunk } from '../../contracts/rock';
import { PLANES, ROCK } from '../../contracts/rock';
import { LINING_ENDS_X, SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import { GROUND_IDS, GROUNDS, layerRow, stuffRow } from './grounds';
import { EDGE_FAR_M } from './material';
import { hashes } from './noise';

export type Buffers = Pick<RockChunk, 'positions' | 'normals' | 'ground' | 'planes'> & Partial<Pick<RockChunk, 'blocks' | 'rest' | 'outline' | 'gapes'>>;

/**
 * What the shader reads of each corner beside its ground: how far it lies from the outline of its block's face, as a share of
 * `EDGE_FAR_M`, how far the crack there gapes, the kind of plane, and a tone of the block's own, 0 to 31. Rock that names no
 * outline has no joints to show.
 */
export function edges({ planes, blocks, outline, gapes }: Buffers): Uint16Array {
  const out = new Uint16Array(planes.length * 12), full = 65535 / EDGE_FAR_M;
  for (let v = 0; v < planes.length * 3; v++) {
    const t = Math.floor(v / 3), o = v * 4;
    out[o] = outline ? Math.min(65535, outline[v]! * full) : 65535;
    out[o + 1] = (gapes?.[v] ?? 0) * 257;
    out[o + 2] = planes[t]!;
    out[o + 3] = blocks ? Math.imul(blocks[t]!, 0x9e3779b1) >>> 27 : 16;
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

const { line: [, [beforeX], [, turnZ]], widthM } = SITE.adit;
const SOUTH_Z = turnZ + widthM / 2;
/** True places as near to the wall as this are its own, and not the roof's or the floor's (m). */
const FACE_M = 0.03;
/** Attributes whose last numbers are names and not measures: how many come before those. */
const MEASURES: Readonly<Record<string, number>> = { position: 3, normal: 3, ground: 0, edge: 2 };

/**
 * The rock reports its south wall from a little before the lining's end. That part would stand in the open, seen from behind,
 * so the wall is cut off at the lining's edge. A triangle keeps its place in the list. Where two are needed for what is left
 * of one, the second goes before all others for the eye, and `front` says which each of those is a part of, or after them all
 * for the shadows.
 */
export function fromLining(geometry: BufferGeometry, { rest, seen, castsFrom }: Pick<RockChunk, 'rest' | 'seen' | 'castsFrom'>): { geometry: BufferGeometry; front: readonly number[] } {
  const p = geometry.getAttribute('position').array, all = p.length / 9;
  const before = (i: number) => p[i * 3]! > beforeX && p[i * 3]! < LINING_ENDS_X;
  /** Corners that move to the edge, on the way from one corner of their triangle to another. */
  const cuts: { corner: number; from: number; towards: number }[] = [], more: { t: number; corners: { from: number; towards: number }[] }[] = [];
  for (let t = 0; t < all; t++) {
    const own = [t * 3, t * 3 + 1, t * 3 + 2], gone = own.filter(before).length;
    if (!gone || own.some((k) => rest[k * 3 + 2]! < SOUTH_Z - FACE_M)) continue;
    // Turned until the corner that is alone on its side comes first.
    if (gone < 3) while (before(own[0]!) === before(own[1]!) || before(own[0]!) === before(own[2]!)) own.push(own.shift()!);
    const [a, b, c] = own as [number, number, number];
    if (gone === 3) cuts.push({ corner: b, from: a, towards: a }, { corner: c, from: a, towards: a });
    else if (gone === 2) cuts.push({ corner: b, from: a, towards: b }, { corner: c, from: a, towards: c });
    else {
      cuts.push({ corner: a, from: b, towards: a });
      more.push({ t, corners: [{ from: b, towards: a }, { from: c, towards: c }, { from: c, towards: a }] });
    }
  }
  const front = more.filter(({ t }) => t < seen), back = more.filter(({ t }) => t >= castsFrom);
  if (!cuts.length) return { geometry, front: [] };
  // What the core sent stays as it is.
  for (const [name, measures] of Object.entries(MEASURES)) {
    const { array: old, itemSize, normalized } = geometry.getAttribute(name);
    const cut = new (old.constructor as Float32ArrayConstructor)((front.length + all + back.length) * 3 * itemSize), ownAt = front.length * 3;
    cut.set(old, ownAt * itemSize);
    const put = (to: number, from: number, towards: number) => {
      const far = from === towards ? 0 : (LINING_ENDS_X - p[from * 3]!) / (p[towards * 3]! - p[from * 3]!);
      for (let k = 0; k < itemSize; k++) {
        const at = old[from * itemSize + k]!;
        cut[to * itemSize + k] = k < measures ? at + (old[towards * itemSize + k]! - at) * far : at;
      }
    };
    for (const { corner, from, towards } of cuts) put(ownAt + corner, from, towards);
    front.forEach(({ corners }, i) => corners.forEach(({ from, towards }, k) => put(i * 3 + k, from, towards)));
    back.forEach(({ corners }, i) => corners.forEach(({ from, towards }, k) => put(ownAt + (all + i) * 3 + k, from, towards)));
    geometry.setAttribute(name, new BufferAttribute(cut, itemSize, normalized));
  }
  geometry.setAttribute('rest', geometry.getAttribute('position'));
  return { geometry, front: front.map(({ t }) => t) };
}

const BROKEN = PLANES.indexOf('broken');

/** The mound under a heap's pieces, so that nothing is seen through it: rings from the foot to the top. */
const MOUND = new ConeGeometry(0.95, 0.93, 20, 4, true).translate(0, 0.465, 0).toNonIndexed().getAttribute('position');
/** At most so many pieces lie on it, of stone and of earth. */
const MOST_STONES = 40, MOST_CLODS = 90;

/** A heap at its natural slope, the cone it is walked on as, of pieces of what is in it. Its middle is on the ground. */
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
  /** Large enough that they cover the mound. Null: it breaks into stones. */
  const clodM = (stuff: string) => {
    const is = GROUNDS[GROUND_IDS[stuffRow(stuff)]!].clodM;
    return is === undefined ? null : is && Math.max(is, 0.12 * r);
  };
  const most = stuffs.reduce((a, b) => (volume(b[1], b[0]) > volume(a[1], a[0]) ? b : a), ['rubble', 0] as [string, number])[0];
  const clod = clodM(most), count = Math.round(clod === null ? Math.min(MOST_STONES, 9 + total * 1400) : clod && Math.min(MOST_CLODS, 14 + 1.3 * (r / clod) ** 2));
  const under = MOUND.count / 3, triangles = under + count * 20;
  const positions = new Float32Array(triangles * 9), normals = new Float32Array(triangles * 9);
  const ground = new Uint8Array(triangles * 12), blocks = new Uint32Array(triangles);
  const stone = new IcosahedronGeometry(1, 0).getAttribute('position');
  const matrix = new Matrix4(), turn = new Quaternion(), at = new Vector3(), size = new Vector3(), v = [new Vector3(), new Vector3(), new Vector3()] as const;
  const normal = new Vector3(), side = new Vector3();
  for (let i = 0; i < MOUND.count; i++) {
    const [x, y, z] = [MOUND.getX(i), MOUND.getY(i), MOUND.getZ(i)], uneven = 0.94 + 0.12 * ((Math.sin(x * 9.1 + z * 23.7 + y * 5.3 + seed) * 43.7) % 1);
    v[0].set(x * r * uneven, Math.max(0, y * h * uneven), z * r * uneven).toArray(positions, i * 3);
    normal.set(x, 0.95 / ROCK.heapSlope, z).normalize().toArray(normals, i * 3);
    ground[i * 4] = stuffRow(most);
  }
  for (let i = 0; i < count; i++) {
    // From the middle outwards, big ones at the foot, each sunk in the slope until no more than its back stands out.
    const out01 = Math.sqrt((i + 0.5) / count), angle = i * 2.39996 + random();
    const stuff = pick(random()), size01 = random(), earth = clodM(stuff) !== null;
    const big = earth ? Math.min(0.4 * r, (clodM(stuff) || 0.02) * (0.6 + 0.9 * size01 ** 2)) : r * (0.17 + 0.23 * size01) * (1 + 0.25 * out01) * (count < 14 ? 1.35 : 1);
    size.set(big, big * (0.6 + 0.3 * random()), big * (0.7 + 0.4 * random()));
    at.set(Math.cos(angle) * out01 * (r - big * 0.5), 0, Math.sin(angle) * out01 * (r - big * 0.5));
    at.y = Math.max(0, h * (1 - out01) - size.y * 0.7);
    turn.setFromAxisAngle(normal.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * 6.28);
    matrix.compose(at, turn, size);
    const row = stuffRow(stuff);
    const bumps = Array.from({ length: 12 }, () => 0.78 + 0.4 * random());
    for (let t = 0; t < 20; t++) {
      const o = (under + i * 20 + t) * 3;
      blocks[under + i * 20 + t] = i + 1;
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
      // Half way between the flat face and a round stone: worn, not cut like a gem. A clod is rounder still.
      for (let k = 0; k < 3; k++) side.subVectors(v[k]!, at).normalize().multiplyScalar(earth ? 2.6 : 1.5).add(normal).normalize().toArray(normals, (o + k) * 3);
    }
  }
  return { positions, normals, ground, planes: new Uint8Array(triangles).fill(BROKEN), blocks };
}

/** Rows of the look table as themselves, for what is not a layer of the core. */
export const OWN_ROWS: readonly number[] = Array.from({ length: 64 }, (_, i) => i);
