/** Triangles for the rock's shader: what the core reports, made ready to draw, and heaps, which the core gives no shape for. */
import { BufferAttribute, BufferGeometry, ConeGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { RockChunk } from '../../contracts/rock';
import { PLANES, ROCK } from '../../contracts/rock';
import { SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import { GROUND_IDS, GROUNDS, layerRow, stuffRow } from './grounds';
import { EDGE_FAR_M } from './material';
import { hashes } from './noise';

export type Buffers = Pick<RockChunk, 'positions' | 'normals' | 'ground' | 'planes'> & Partial<Pick<RockChunk, 'blocks' | 'key'>> & {
  /** Broken stones, which have no joints to show at their edges. */
  loose?: boolean;
};

const SAME_M = 1e-4;
/** A face with more triangles than this is not searched further back for a shared edge. */
const FACE_TRIANGLES = 40;
/** A face and its broken rim, which slopes back into the crack, are one face of the block. */
const RIM_COS = 0.75;
/** How deep a rim goes where the next block is flush with this one, as `rock/mesh.ts` breaks it (m). At a corner that stands out it goes less deep. */
const GROOVE_M = 0.006;

/** For each corner how far down in a crack it lies: 0 on the flat of the face, 255 at the bottom. The first triangle of a face is its flat middle. */
export function grooves({ positions: p, normals: n, planes, blocks, loose }: Buffers): Uint8Array {
  const out = new Uint8Array(planes.length * 3);
  let first = 0;
  if (!loose) for (let t = 1; t < planes.length; t++) {
    const a = first * 9, own = t * 9;
    if (planes[t] !== planes[first] || (blocks && blocks[t] !== blocks[first]) || n[a]! * n[own]! + n[a + 1]! * n[own + 1]! + n[a + 2]! * n[own + 2]! < RIM_COS) {
      first = t;
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const v = own + k * 3, down = (p[a]! - p[v]!) * n[a]! + (p[a + 1]! - p[v + 1]!) * n[a + 1]! + (p[a + 2]! - p[v + 2]!) * n[a + 2]!;
      out[t * 3 + k] = Math.round(Math.min(1, Math.max(0, down / GROOVE_M)) * 255);
    }
  }
  return out;
}

/**
 * For each vertex, how far it lies from each side of its triangle that is an outline of a block's face, which is how a crack is
 * found under the reticle. Interpolated, that is the true distance to the outline everywhere on the face. A side shared with
 * another triangle of the same face is no outline, nor is one where a chunk ends. The core writes a face's triangles one after
 * another, so only near neighbours in the list are compared. The fourth number is for the shader: the kind of plane, above it
 * a tone of the block's own, and above that how deep in a crack the vertex lies.
 */
export function outline(buffers: Buffers, deep = grooves(buffers)): Uint16Array {
  const { positions: p, normals: n, planes, blocks, loose, key } = buffers, triangles = planes.length;
  const out = new Uint16Array(triangles * 12);
  const oneFace = (s: number, t: number) => planes[s] === planes[t] && (!blocks || blocks[s] === blocks[t])
    && n[s * 9]! * n[t * 9]! + n[s * 9 + 1]! * n[t * 9 + 1]! + n[s * 9 + 2]! * n[t * 9 + 2]! > RIM_COS;
  /** Bits of the sides of each triangle that lie inside a face. Side k is opposite corner k. */
  const inner = new Uint8Array(triangles);
  if (!loose) {
    // A side by its middle, to a tenth of a millimetre: the same whichever way round it is written.
    const sides = new Int32Array(triangles * 3);
    for (let t = 0; t < triangles; t++) for (let k = 0; k < 3; k++) {
      const a = (t * 3 + (k + 1) % 3) * 3, b = (t * 3 + (k + 2) % 3) * 3;
      sides[t * 3 + k] = Math.imul(Math.round((p[a]! + p[b]!) * 1e4), 73856093) ^ Math.imul(Math.round((p[a + 1]! + p[b + 1]!) * 1e4), 19349663) ^ Math.imul(Math.round((p[a + 2]! + p[b + 2]!) * 1e4), 83492791);
    }
    for (let t = 1; t < triangles; t++) for (let s = t - 1; s >= 0 && s >= t - FACE_TRIANGLES && oneFace(s, t); s--) {
      for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) if (sides[t * 3 + k] === sides[s * 3 + j]) {
        inner[t]! |= 1 << k;
        inner[s]! |= 1 << j;
      }
    }
  }
  if (key) for (let axis = 0; axis < 3; axis++) for (let end = 0; end < 2; end++) {
    const wall = (key[axis]! + end) * ROCK.chunkM;
    for (let t = 0; t < triangles; t++) {
      const on = (Math.abs(p[t * 9 + axis]! - wall) < SAME_M ? 1 : 0) | (Math.abs(p[t * 9 + 3 + axis]! - wall) < SAME_M ? 2 : 0) | (Math.abs(p[t * 9 + 6 + axis]! - wall) < SAME_M ? 4 : 0);
      if ((on & 6) === 6) inner[t]! |= 1;
      if ((on & 5) === 5) inner[t]! |= 2;
      if ((on & 3) === 3) inner[t]! |= 4;
    }
  }
  const full = 65535;
  const height = [0, 0, 0];
  for (let t = 0; t < triangles; t++) {
    const a = t * 9;
    const tone = blocks ? (Math.imul(blocks[t]!, 0x9e3779b1) >>> 27) : 16;
    const ux = p[a + 3]! - p[a]!, uy = p[a + 4]! - p[a + 1]!, uz = p[a + 5]! - p[a + 2]!;
    const vx = p[a + 6]! - p[a]!, vy = p[a + 7]! - p[a + 1]!, vz = p[a + 8]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const twice = (Math.sqrt(nx * nx + ny * ny + nz * nz) / EDGE_FAR_M) * full;
    height[0] = twice / Math.sqrt((vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2 + 1e-18);
    height[1] = twice / Math.sqrt(vx * vx + vy * vy + vz * vz + 1e-18);
    height[2] = twice / Math.sqrt(ux * ux + uy * uy + uz * uz + 1e-18);
    for (let corner = 0; corner < 3; corner++) {
      const o = (t * 3 + corner) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = loose || inner[t]! >> k & 1 ? full : corner === k ? Math.min(full - 1, height[k]!) : 0;
      out[o + 3] = planes[t]! + 8 * tone + 256 * deep[t * 3 + corner]!;
    }
  }
  return out;
}

/** `rowOf` turns a layer index of the core into a row of the look table. `restAt`: where the middle of a loose piece came from. */
export function rockGeometry(buffers: Buffers, rowOf: readonly number[], restAt?: readonly [number, number, number]): BufferGeometry {
  const { positions, ground } = buffers;
  const made = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  made.setAttribute('position', position);
  const deep = grooves(buffers);
  made.setAttribute('normal', new BufferAttribute(buffers.loose ? buffers.normals : easeRims(buffers, deep), 3));
  const looks = new Uint8Array(ground);
  for (let i = 0; i < looks.length; i += 4) looks[i] = rowOf[looks[i]!] ?? layerRow('');
  made.setAttribute('ground', new BufferAttribute(looks, 4));
  made.setAttribute('edge', new BufferAttribute(outline(buffers, deep), 4, true));
  // A wall's own place is its place in the hill, so both read the same buffer.
  made.setAttribute('rest', restAt ? new BufferAttribute(positions.map((v, i) => v + restAt[i % 3]!), 3) : position);
  return made;
}

const { line: [, [beforeX, beforeZ], [turnX, turnZ]], widthM } = SITE.adit;
const SOUTH_Z = turnZ + widthM / 2;
/** The lining is cut aslant where the drift goes straight on: so far in its south wall ends. */
const LINED_X = turnX + (widthM / 2) * Math.tan(Math.atan2(beforeZ - turnZ, turnX - beforeX) / 2);
/** Rock lies as deep behind its face as this at most, where a crack is (m). */
const FACE_M = 0.03;

/**
 * The rock reports its south wall from a little before the lining's end. That part would stand in the open, seen from behind,
 * so the wall is cut off at the lining's edge. A triangle keeps its place in the list. Where two are needed for what is left
 * of one, the second is added at the end, and `added` says which it is a part of.
 */
export function fromLining(geometry: BufferGeometry): { geometry: BufferGeometry; added: readonly number[] } {
  const p = geometry.getAttribute('position').array;
  const before = (i: number) => p[i * 3]! > beforeX && p[i * 3]! < LINED_X;
  /** Corners to write: each lies on the edge, on the way from one corner of its triangle to another. */
  const cuts: { to: number; from: number; towards: number }[] = [];
  const added: number[] = [];
  let count = p.length / 3;
  for (let i = 0, all = count; i < all; i += 3) {
    const own = [i, i + 1, i + 2], gone = own.filter(before).length;
    if (!gone || own.some((k) => p[k * 3 + 2]! < SOUTH_Z - FACE_M)) continue;
    // Turned until the corner that is alone on its side comes first.
    if (gone < 3) while (before(own[0]!) === before(own[1]!) || before(own[0]!) === before(own[2]!)) own.push(own.shift()!);
    const [a, b, c] = own as [number, number, number];
    if (gone === 3) cuts.push({ to: b, from: a, towards: a }, { to: c, from: a, towards: a });
    else if (gone === 2) cuts.push({ to: b, from: a, towards: b }, { to: c, from: a, towards: c });
    else {
      cuts.push({ to: a, from: b, towards: a }, { to: count, from: b, towards: a }, { to: count + 1, from: c, towards: c }, { to: count + 2, from: c, towards: a });
      added.push(i / 3);
      count += 3;
    }
  }
  if (!cuts.length) return { geometry, added };
  // What the core sent stays as it is.
  for (const name of ['position', 'normal', 'ground', 'edge']) {
    const { array: old, itemSize, normalized } = geometry.getAttribute(name);
    const cut = new (old.constructor as Float32ArrayConstructor)(count * itemSize);
    cut.set(old);
    for (const { to, from, towards } of cuts) {
      const far = from === towards ? 0 : (LINED_X - p[from * 3]!) / (p[towards * 3]! - p[from * 3]!);
      for (let k = 0; k < itemSize; k++) {
        const at = old[from * itemSize + k]!;
        // A layer, a kind of plane and a tone are names, not measures.
        cut[to * itemSize + k] = name === 'ground' || k === 3 ? at : at + (old[towards * itemSize + k]! - at) * far;
      }
    }
    geometry.setAttribute(name, new BufferAttribute(cut, itemSize, normalized));
  }
  geometry.setAttribute('rest', geometry.getAttribute('position'));
  return { geometry, added };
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
  return { positions, normals, ground, planes: new Uint8Array(triangles).fill(BROKEN), blocks, loose: true };
}

/** Of a rim's slope, how much is lit as one, beside a crack and where a corner stands out. All of it looks like a bevelled tile. */
const CRACK_LEANS = 0.03, EDGE_LEANS = 0.4;

/**
 * The core breaks every rim back alike. Where two blocks are flush the rim is lit nearly as the face it belongs to, and the
 * shader draws the crack. Where a corner stands out it is worn round, here more and there less.
 */
function easeRims({ normals: n, planes, blocks }: Buffers, deep: Uint8Array): Float32Array {
  const out = new Float32Array(n);
  let first = 0;
  const v = new Vector3();
  for (let t = 1; t < planes.length; t++) {
    const flat = first * 9, own = t * 9;
    const together = planes[t] === planes[first] && (!blocks || blocks[t] === blocks[first]);
    const cos = n[flat]! * n[own]! + n[flat + 1]! * n[own + 1]! + n[flat + 2]! * n[own + 2]!;
    if (!together || cos < RIM_COS) {
      first = t;
      continue;
    }
    if (cos > 0.9999) continue;
    // The two triangles of one side lean alike, since their slope is the same.
    const lean = (Math.abs(Math.sin(n[own]! * 127.1 + n[own + 1]! * 311.7 + n[own + 2]! * 74.7 + (blocks?.[t] ?? 0) * 0.013) * 43758.5) % 1) ** 1.6
      * (Math.max(deep[t * 3]!, deep[t * 3 + 1]!, deep[t * 3 + 2]!) > 200 ? CRACK_LEANS : EDGE_LEANS);
    v.set(n[flat]! + (n[own]! - n[flat]!) * lean, n[flat + 1]! + (n[own + 1]! - n[flat + 1]!) * lean, n[flat + 2]! + (n[own + 2]! - n[flat + 2]!) * lean).normalize();
    for (let k = 0; k < 9; k += 3) v.toArray(out, own + k);
  }
  return out;
}

/** Rows of the look table as themselves, for what is not a layer of the core. */
export const OWN_ROWS: readonly number[] = Array.from({ length: 64 }, (_, i) => i);
