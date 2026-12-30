/**
 * The yard (docs/02 §5): worn ground between the door, the workplaces, the stream and the adit; the hillside; the wood's
 * edge beyond the water. Stone and timber go into the workshop's own batch, so the yard adds few draw calls.
 */
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SITE } from '../../contracts/site';
import { buildAdit } from '../adit';
import { timber } from '../architecture';
import { alongSegment, bevelBox, jitterGeometry, trs } from '../kit';
import { mulberry32, range } from '../rng';
import { cliffTextures, fbm } from '../textures';
import type { PartBatch } from '../workshop/parts';
import type { Room } from '../workshop/room';
import { streamSurface } from './stream';
import { cliffMaterial } from './cliff';

const { yard, bog, hill, adit, door } = SITE;
const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The trees at the edge that can be felled, three of each wood. The first of a row goes first. */
export const TREES = {
  larch: [[-2.6, 15.5], [-1.7, 15.9], [-3.1, 16.3]],
  ash: [[0.6, 15.5], [1.5, 15.9], [0.1, 16.4]],
  oak: [[3.9, 15.5], [4.9, 16], [3.2, 16.5]],
} as const;
export type TreeWood = keyof typeof TREES;
const LEAF: Readonly<Record<TreeWood, Color>> = { larch: new Color(0.115, 0.125, 0.04), ash: new Color(0.075, 0.105, 0.03), oak: new Color(0.085, 0.085, 0.028) };
/** Where clay, sand and fieldstone are dug: in the stream's near bank and its bed. */
export const DIGS = { clay: { x: -2.7, z: 13.55 }, sand: { x: 2.3, z: 13.6 }, fieldstone: { x: -0.4, z: 14.3 } } as const;
export type DigStuff = keyof typeof DIGS;

/** The gate in the north wall: whoever comes to the yard comes in there. */
export const GATE = { x0: 6.3, x1: 7.5, z: 2.78 } as const;

/** The ways people walk, worn bare: from the door to the adit, the bog, the stream and between the workplaces. */
const WAYS: readonly (readonly [number, number, number, number])[] = [
  [1.4, 2.6, 1.6, 6], [1.6, 6, 9, 7], [1.6, 5, 5.4, 9.8], [1.4, 6, 0.9, 13.3], [-0.9, 8.6, 1.4, 7.4], [-0.9, 11, 0.8, 10.6], [-1.2, 5.6, 1.5, 5],
];
const wayOff = (x: number, z: number): number => Math.min(...WAYS.map(([ax, az, bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}));
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const noise = (x: number, z: number, seed: number) => fbm(((x / 32) % 1 + 1) % 1, ((z / 32) % 1 + 1) % 1, 16, 16, 3, seed);

/** Where the stream's banks begin to slope, the near one and the far one: no straighter than water leaves them. */
const banks = (x: number): readonly [near: number, far: number] =>
  [Math.max(bog.maxZ + 0.04, 13.8 + 0.75 * (noise(x * 1.5, 2, 41) - 0.5) + smooth(2.8, 3.5, x) * (0.085 + 0.09 * Math.sin(x * 4.1))), 14.97 + 0.7 * (noise(x * 1.5, 9, 43) - 0.5)];
/** West of the fence the land falls away, and the stream with it. */
const drop = (x: number): number => -0.7 * Math.max(0, yard.minX - 0.25 - x);
/** Height of the ground as drawn. Where the player walks it is level; the stream's bed is a hand deep. */
function groundY(x: number, z: number): number {
  const [near, far] = banks(x);
  const bed = -0.13 * smooth(near, near + 0.28, z) * (1 - smooth(far - 0.34, far, z));
  const wood = 0.3 * Math.max(0, z - 15.1) ** 0.8 + 0.12 * (noise(x, z, 3) - 0.5) * smooth(15, 16.5, z);
  return -0.002 + bed + wood + drop(x);
}
/** How far a place lies outside the bog that can be dug (m). */
const offBog = (x: number, z: number): number => Math.hypot(Math.max(bog.minX - x, 0, x - bog.maxX), Math.max(bog.minZ - z, 0, z - bog.maxZ));

/** Grid lines from `from` to `to` that fall on every one of `at`. */
function lines(from: number, to: number, step: number, at: readonly number[]): number[] {
  const marks = [from, ...at.filter((v) => v > from && v < to).sort((a, b) => a - b), to];
  return marks.slice(1).flatMap((end, i) => {
    const start = marks[i]!, count = Math.max(1, Math.round((end - start) / step));
    return Array.from({ length: count }, (_, k) => start + ((end - start) * k) / count);
  }).concat(to);
}

/** The grid of the ground, closer by the bog's rim and across the stream. */
const joined = (...parts: number[][]) => [...new Set(parts.flat())].sort((a, b) => a - b);
const XS = joined([-18, -14, -12, -10, -8.5, -7, -6, -5], lines(-4, hill.minX + 1.8, 0.19, [-3.5, bog.minX, bog.maxX, 3.5, hill.minX]), lines(bog.minX - 0.6, bog.minX, 0.15, []), lines(bog.maxX, bog.maxX + 0.6, 0.15, []));
const ZS = joined(lines(-5, bog.minZ, 0.32, [door.minZ + 0.5]), lines(bog.minZ - 0.6, bog.minZ, 0.15, []), lines(bog.minZ, bog.maxZ, 0.32, []), lines(bog.maxZ, 15.2, 0.1, []), lines(15.2, 24, 0.32, []));

function ground(): BufferGeometry {
  const xs = XS, zs = ZS;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = [];
  const masks: number[] = [];
  const trackClay = new Color(1.26, 0.89, 0.82), grass = new Color(0.56, 0.74, 0.47), dry = new Color(1.05, 0.95, 0.66), earth = new Color(1.85, 1.12, 0.91), gravel = new Color(2.1, 1.75, 1.6), mud = new Color(0.62, 0.4, 0.3), turf = new Color(0.67, 0.6, 0.45), c = new Color();
  for (const z of zs) for (const x of xs) {
    pos.push(x, groundY(x, z), z);
    uv.push(x / 2.2, z / 2.2);
    const n = noise(x, z, 11);
    c.copy(grass).lerp(dry, smooth(0.45, 0.7, n));
    c.lerp(earth, (1 - smooth(0.25, 0.95, wayOff(x, z) + 0.7 * (n - 0.5))) * 0.95);
    const [near, far] = banks(x), rough = 0.5 * (noise(x * 4, z * 4, 13) - 0.5);
    const bank = Math.min(z - near, far - z);
    const meadow = smooth(0.37, 0.94, wayOff(x, z) + rough) * smooth(0, 0.5, -bank) * smooth(0, 0.5, offBog(x, z));
    const damp = smooth(-0.38, 0.1, bank + rough * 0.53);
    masks.push(meadow, damp, smooth(0.28, 0.69, noise(x * 2, z * 2, 64)));
    c.lerp(mud, damp);
    c.lerp(gravel, smooth(near - 0.1, near + 0.25, z + rough) * (1 - smooth(far - 0.3, far + 0.15, z + rough)) * 0.8);
    // Round the bog, and between it and the stream, the ground is black and wet.
    c.lerp(mud, (1 - smooth(0.1, 0.75, offBog(x, z) + 1.4 * (noise(x * 2.4, z * 2.4, 15) - 0.5))) * (1 - smooth(near, near + 0.2, z)) * 0.95);
    // The turf that creeps in over the bog's rim (`render/rock/material.ts`) comes from here: at the rim it has the same colour.
    c.lerp(turf, (1 - smooth(0.05, 0.5, offBog(x, z) + 0.9 * (noise(x * 4.3, z * 4.3, 17) - 0.4))) * (1 - smooth(near - 0.1, near + 0.1, z)));
    c.multiplyScalar(0.92 + 0.3 * (noise(x * 3, z * 3, 5) - 0.5));
    const track = smooth(3, 8.7, x) * (1 - smooth(0.42, 1.24, Math.abs(z - mouthZ) + rough));
    c.lerp(trackClay, track);
    c.multiplyScalar(1 - 0.58 * smooth(8.1, 9.25, x));
    // Under the wood little light gets down.
    c.multiplyScalar(1 - 0.45 * smooth(15.5, 18, z));
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const x = (xs[i]! + xs[i + 1]!) / 2, z = (zs[j]! + zs[j + 1]!) / 2;
    // The bog cut belongs to the hill, and the smithy has its own floor.
    if ((x > bog.minX && x < bog.maxX && z > bog.minZ && z < bog.maxZ) || (Math.abs(x) < 3.5 && z < door.maxZ)) continue;
    const a = j * xs.length + i, b = a + 1, d = a + xs.length;
    index.push(a, d, b, b, d, d + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('cover', new Float32BufferAttribute(masks, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// The same tilted beds run through the high spur, the notch and the scree at their foot.
const mouthZ = adit.line[0][1], half = adit.widthM / 2, lintel = adit.floorY + adit.heightM;
const ridge = (z: number) => 6.4 + 1.5 * Math.cos(z * 0.48 - 1.1) + 0.78 * Math.cos(z * 1.33)
  + 2.2 * (noise(z * 1.6, 7, 29) - 0.5) + 0.48 * (noise(z * 5, 11, 33) - 0.5);
const bedAt = (z: number, y: number) => y + 0.21 * z + 0.24 * Math.sin(z * 0.86) + 0.14 * noise(z * 3, y, 54);
function relief(z: number, y: number) {
  const bed = bedAt(z, y), course = noise(z * 0.72, bed * 3.7, 23);
  const joint = noise((z - y * 0.32) * 2.6, y * 0.65, 21);
  const shelf = smooth(0.39, 0.61, course);
  const edge = Math.hypot(Math.max(0, Math.abs(z - mouthZ) - half), Math.max(0, y - lintel));
  const rise = smooth(0, 1.8, y);
  const back = smooth(0.48, 1, y / ridge(z));
  const cut = Math.max(0, 0.05 + 0.89 * joint + 0.59 * shelf + 0.21 * noise(z * 5, y * 6, 27) - rise * 0.51);
  const x = hill.minX + smooth(0, 0.72, edge) * (cut + back * (2.7 + 1.7 * joint));
  return { x, joint, shelf, back };
}

/** The slot cut in the hill ends exactly on the first four edges of the shared lining. */
function hillside(): BufferGeometry {
  const z0 = mouthZ - half, z1 = mouthZ + half;
  const zs = lines(hill.minZ, hill.maxZ + 6, 0.14, [z0, z1]), ys = lines(0, 7, 0.135, [lintel]);
  const pos: number[] = [], col: number[] = [], uv: number[] = [], index: number[] = [];
  const rock = new Color(1.12, 1.12, 1.15), rust = new Color(1.32, 0.82, 0.51), turf = new Color(0.39, 0.53, 0.24), c = new Color();
  ys.forEach((row, r) => {
    for (const z of zs) {
      const y = row <= lintel ? row : lintel + (row - lintel) * (ridge(z) - lintel) / (7 - lintel);
      const { x, joint, shelf, back } = relief(z, y);
      pos.push(x, r === 0 ? -0.08 : y, z);
      uv.push(z / 2.9, (bedAt(z, y) + 0.56 * x) / 2.9);
      const stain = smooth(0.48, 0.74, noise(z * 1.5, y * 0.6, 31));
      const moss = smooth(0.49, 0.72, noise(z * 2.6, y * 3, 65) + 0.26 * back + 0.14 * (1 - smooth(0, 1, y)));
      c.copy(rock).lerp(rust, stain * 0.8).lerp(turf, moss);
      c.multiplyScalar((1.4 - 0.7 * joint - 0.39 * shelf) * (0.42 + 0.58 * smooth(0, 0.78, y)));
      col.push(c.r, c.g, c.b);
    }
  });
  for (let r = 0; r < ys.length - 1; r++) for (let i = 0; i < zs.length - 1; i++) {
    const z = (zs[i]! + zs[i + 1]!) / 2;
    if (z > z0 && z < z1 && ys[r + 1]! <= lintel) continue;
    const a = r * zs.length + i, b = a + 1, d = a + zs.length;
    index.push(a, b, d, b, d + 1, d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Fractured plates. Flatten the broad faces, shear the ends, then expose one edge of each in a common bed. */
function outcrop(batch: PartBatch): void {
  const rng = mulberry32(9182), pick = (a: number, b: number) => range(rng, a, b);
  const shale = (x: number, y: number, z: number, w: number, h: number, d: number, dip: number, yaw: number) => {
    const g = new IcosahedronGeometry(1, d > 0.35 ? 1 : 0);
    const p = g.getAttribute('position'), skew = pick(-0.45, 0.45), seed = rng() * 19;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      const chip = 1 + 0.13 * Math.sin(7 * a + 9 * b + seed) * Math.cos(5 * c + seed);
      p.setXYZ(i, w * (a * chip + 0.18 * c), h * Math.tanh(2.8 * b) * chip, d * (c * chip + skew * b));
    }
    g.computeVertexNormals();
    const tint = new Color(0.92, 0.88, 0.82).lerp(new Color(0.63, 0.72, 0.74), rng());
    if (y < 0.3) tint.multiplyScalar(0.71);
    batch.add('hearthStone', g, trs(x, y, z, dip, yaw, pick(-0.18, 0.18)), { tint, vary: 0.27, tile: [1.2, 1.2] });
  };
  for (let i = 0; i < 72; i++) {
    const z = pick(2.6, 13), y = pick(0.16, ridge(z) * 0.77);
    const size = pick(0.48, 1.34);
    if (Math.abs(z - mouthZ) < half + 1.45 * size && y < lintel + 0.95 * size) continue;
    const x = relief(z, y).x + 0.33 * size;
    shale(Math.max(hill.minX + 0.63 * size, x), y, z, size * 0.68, pick(0.23, 0.66) * size, size, pick(0.06, 0.36), pick(-0.31, 0.31));
  }
  // Larger fallen flakes catch at the toe, fines wash out along the margins of the track.
  for (let i = 0; i < 490; i++) {
    const toe = i < 260, x = toe ? hill.minX + 0.54 - 1.48 * rng() ** 2 : pick(3.1, hill.minX);
    const z = toe ? pick(3, 13.4) : 6 + (x - 1.6) / 7.4 + (i % 2 ? 1 : -1) * pick(0.1, 1.13);
    if (offBog(x, z) < 0.1 || (toe && Math.abs(z - mouthZ) < 1.23)) continue;
    const size = toe ? pick(0.075, 0.48) * smooth(7.75, 9.34, x) + 0.025 : pick(0.012, 0.056);
    shale(x, 0, z, size * 0.8, size * pick(0.23, 0.49), size, pick(-0.21, 0.38), rng() * 6);
  }
}

/** Bracken in fans at damp joints. Pairs of pointed leaflets get shorter towards the tip. */
function bracken(batch: PartBatch): void {
  const rng = mulberry32(836), p = new Vector3(), side = new Vector3();
  for (let i = 0; i < 46; i++) {
    const z = range(rng, 3.1, 13.38);
    if (Math.abs(z - mouthZ) < 1.04) continue;
    const high = i > 28, y = high ? range(rng, 0.65, ridge(z) * 0.83) : 0;
    const x = high ? relief(z, y).x + 0.05 : range(rng, 8.43, 9.08);
    const verts: number[] = [];
    for (let j = 0; j < 7; j++) {
      const a = (j + rng()) * 0.9, length = range(rng, 0.2, 0.51);
      const dx = high ? -Math.abs(Math.cos(a)) : Math.cos(a), dz = Math.sin(a);
      side.set(-dz, 0, dx);
      const at = (t: number) => v3(x + dx * t * length, y + (1.95 - 1.64 * t) * t * length, z + dz * t * length);
      for (let k = 0; k < 9; k++) {
        const t = k / 9, base = at(t), tip = at(t + 1 / 9);
        for (const s of [-1, 1]) {
          p.copy(tip).addScaledVector(side, s * length * (0.019 + 0.13 * Math.sin(2.75 * t + 0.65)));
          const stem = base.clone().lerp(tip, 0.51);
          p.y -= length * 0.04;
          verts.push(...base.toArray(), ...stem.toArray(), ...p.toArray());
        }
      }
    }
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(verts, 3));
    batch.add('bracken', g, undefined, { tint: i % 4 ? 0x43532a : 0x68602b, vary: 0.31 });
  }
}

/** Fine grit breaks up the broad ground colours. Dark wet patches reflect more sky than the trampled clay. */
function wornGround(room: Room): MeshStandardMaterial {
  const mat = room.mats.ground.clone();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grit = { value: room.textures.block.map };
    shader.uniforms.grain = { value: room.textures.block.normalMap };
    shader.vertexShader = 'attribute vec3 cover; varying vec3 turf;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nturf = cover;');
    shader.fragmentShader = 'varying vec3 turf; uniform sampler2D grit, grain;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 at = vMapUv * 2.2;
        vec3 gravel = texture2D(grit, at * 1.32).rgb;
        float track = abs(at.y - 6. - (at.x - 1.6) / 7.4 + .12 * sin(at.x * 1.7) + .12 * gravel.g);
        float rut = 1. - smoothstep(.018, .12, abs(track - .28));
        float wear = smoothstep(2.5, 6., at.x) * (1. - smoothstep(.55, 1., track));
        diffuseColor.rgb *= mix(vec3(1.), vec3(.82, .71, .78) * (1. - rut * .32), wear);
        float wet = smoothstep(6., 9., at.x) * (1. - smoothstep(0.45, 1.7, abs(at.y - 7.)))
                    * (1. - smoothstep(.04, .18, texture2D(grit, at * .43).g));
        vec3 chips = texture2D(grit, mat2(2.8, -2.1, 2.1, 2.8) * at).rgb;
        float bank = smoothstep(.14, .86, turf.y + (gravel.g - .12) * 2.6);
        wet = max(wet, bank);
        float moss = smoothstep(.32, .71, turf.x + (gravel.g - .12) * 3. - .11);
        float sward = smoothstep(.18, .83, turf.z + (chips.g - .12) * 3.);
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.24, 1.08, .92), vec3(.62, .86, .7), sward), moss);
        diffuseColor.rgb *= clamp(.38 + gravel * 2.7 + chips * 2.6, .35, 2.1) * (1. - wet * .38);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.84, .88, .96), bank);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .31, wet);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 dents = texture2D(grain, at * 1.32).xy - .5;
        normal = normalize(normal + tbn * vec3(dents * (1.45 - wet), 0.));`);
  };
  mat.customProgramCacheKey = () => 'yard.track';
  return mat;
}

/** The stream's water: thin over its banks, and beyond the fence white down the slope into the wood. */
function water(): BufferGeometry {
  const xs = XS.concat(11, 12.5), across = [0, 0.07, 0.15, 0.28, 0.5, 0.72, 0.85, 0.93, 1];
  const pos: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = [];
  for (const x of xs) {
    const [near, far] = banks(x), y = -0.045 + drop(x), falls = smooth(-3.7, -5, x);
    for (const t of across) {
      const z = near + (far - near) * t, deep = smooth(0, 0.07, y - groundY(x, z));
      pos.push(x, y, z);
      uv.push((x + 7.5) / 20, t);
      const foam = falls * (0.6 + 1.6 * noise(x * 5, z * 5, 45));
      col.push(1.5 - 0.5 * deep + 3 * foam, 1.25 - 0.25 * deep + 2.6 * foam, 1 + 2.4 * foam, deep);
    }
  }
  for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < across.length - 1; k++) {
    const a = i * across.length + k, b = a + 1, d = a + across.length;
    index.push(a, b, d, b, d + 1, d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const tinted = (g: BufferGeometry, tint: Color): BufferGeometry => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  const n = flat.getAttribute('position').count, rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) tint.toArray(rgb, i * 3);
  flat.setAttribute('color', new BufferAttribute(rgb, 3));
  return flat;
};

/**
 * Leaves or needles as many small blades, turned every way and lit as the whole crown is. `at` gives each blade's place, the
 * way it leans and its size.
 */
function foliage(count: number, at: (i: number) => { p: Vector3; out: Vector3; size: number; shade: number }, tint: Color, rng: () => number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const side = new Vector3(), tip = new Vector3(), n = new Vector3();
  for (let i = 0; i < count; i++) {
    const { p, out, size, shade } = at(i);
    side.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(out).normalize().multiplyScalar(size * 0.26);
    tip.copy(out).multiplyScalar(size);
    pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z, p.x + tip.x, p.y + tip.y, p.z + tip.z);
    n.copy(out).setY(out.y + 0.7).normalize();
    for (let k = 0; k < 3; k++) {
      nor.push(n.x, n.y, n.z);
      const c = shade * (k === 2 ? 1.25 : 0.8);
      col.push(tint.r * c, tint.g * c, tint.b * c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}
/** Drooping tiers round a trunk, thick with needles, narrowing to the top. */
const needles = (count: number, height: number, from: number, radius: number, tint: Color, rng: () => number) => foliage(count, (i) => {
  const t = i < count / 8 ? 0.13 + 0.25 * rng() : Math.sqrt(rng()), up = 1 - t, a = rng() * Math.PI * 2;
  const tier = 0.72 + 0.28 * Math.abs(Math.sin(up * 26)), r = radius * (0.06 + 0.94 * t) * tier * range(rng, 0.12, 1);
  const out = v3(Math.cos(a), -0.45, Math.sin(a)).normalize();
  return { p: v3(Math.cos(a) * r, from + (height - from) * up - 0.25 * r, Math.sin(a) * r), out, size: range(rng, 0.38, 0.64) * (0.5 + 0.6 * t), shade: 0.45 + 0.75 * (r / (radius * (0.06 + 0.94 * t))) };
}, tint, rng);
/** A rounded crown of leaves in a few boughs. */
const leaves = (count: number, y: number, tint: Color, rng: () => number) => {
  const boughs = Array.from({ length: 9 }, (_, i) => v3(Math.cos(i * 2.4) * 0.95 * Math.sqrt(i / 9), y + range(rng, -0.5, 0.9), Math.sin(i * 2.4) * 0.95 * Math.sqrt(i / 9)));
  return foliage(count, (i) => {
    const out = v3(rng() - 0.5, rng() - 0.42, rng() - 0.5).normalize(), r = range(rng, 0.45, 0.85);
    return { p: boughs[i % boughs.length]!.clone().addScaledVector(out, r), out: out.clone().setY(out.y - 0.25).normalize(), size: range(rng, 0.14, 0.26), shade: 0.45 + 0.5 * r + 0.3 * Math.max(0, out.y) };
  }, tint, rng);
};

/**
 * The wood behind the first trees, on the hill, and down in the valley beyond the fence: one shape, drawn many times. Each
 * stand is a mesh of its own, so that what is out of view is not drawn.
 */
function conifers(rng: () => number): InstancedMesh[] {
  const trunk = tinted(new CylinderGeometry(0.03, 0.14, 6.4, 6).translate(0, 3.2, 0), new Color(0.05, 0.037, 0.028));
  const shape = mergeGeometries([trunk, needles(420, 7.2, 0.7, 1.35, new Color(0.026, 0.044, 0.022), rng)]);
  const wood = Array.from({ length: 58 }, () => {
    const x = range(rng, -7, 11), z = 16.9 + 7 * Math.sqrt(rng());
    return v3(x, groundY(x, Math.min(z, 24)) - 0.1, z);
  });
  const onHill = Array.from({ length: 20 }, () => {
    const z = range(rng, -5, 22);
    return v3(relief(z, ridge(z)).x - 0.22, ridge(z) - 0.8, z);
  });
  // Their tops stand below the fence: one looks out over them.
  const valley = Array.from({ length: 34 }, () => v3(range(rng, -17, -7.5), range(rng, -8.6, -7.1), range(rng, -7, 22)));
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
  const m = new Matrix4(), q = new Quaternion(), up = v3(0, 1, 0);
  return Object.entries({ wood, hill: onHill, valley }).map(([name, stand]) => {
    const trees = new InstancedMesh(shape, material, stand.length);
    stand.forEach((at, i) => {
      const s = range(rng, 0.85, 1.35);
      trees.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, rng() * 6.3), v3(s, s * range(rng, 0.95, 1.2), s)));
      trees.setColorAt(i, new Color().setRGB(range(rng, 0.75, 1.2), range(rng, 0.8, 1.1), range(rng, 0.7, 1)));
    });
    trees.name = `yard:${name}`;
    trees.computeBoundingSphere();
    return trees;
  });
}

/** A bent fan of blades. The short, spent leaves at its foot hide the joins with the turf. */
function tufts(rng: () => number, breeze: { value: number }): InstancedMesh {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + rng() * 0.5, c = Math.cos(a), s = Math.sin(a);
    const tall = i < 6, h = range(rng, 0.12, 0.23) * (tall ? 1 : 0.42);
    const lean = range(rng, 0.05, 0.17), w = range(rng, 0.006, 0.014);
    const r = range(rng, 0.005, 0.06), straw = tall ? rng() * 0.27 : 0.43;
    const blade = (out: number, y: number, across: number, light: number) => {
      pos.push(c * (r + out) - s * across, y, s * (r + out) + c * across);
      nor.push(0.32 * c, 0.95, 0.32 * s);
      col.push(light * (0.86 + straw), light, light * 0.76);
    };
    const j = pos.length / 3;
    for (const side of [-1, 1]) blade(0, -0.012, side * w, 0.24);
    if (tall) {
      for (const side of [-1, 1]) blade(lean * 0.27, h * 0.73, side * w * 0.68, 0.91);
      index.push(j, j + 1, j + 2, j + 1, j + 3, j + 2, j + 2, j + 3, j + 4);
    } else index.push(j, j + 1, j + 2);
    blade(lean, h, 0, tall ? 1.68 : 1.05);
  }
  const blades = new BufferGeometry();
  blades.setAttribute('position', new Float32BufferAttribute(pos, 3));
  blades.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  blades.setAttribute('color', new Float32BufferAttribute(col, 3));
  blades.setIndex(index);
  const plants: [number, number, number, boolean][] = [];
  const digs = Object.values(DIGS);
  const sow = (x: number, z: number, sedge: boolean) => {
    const [near, far] = banks(x);
    if (offBog(x, z) < 0.12 || (z > near + 0.04 && z < far - 0.07)) return;
    if (z > 12.9 && digs.some(p => Math.hypot(p.x - x, p.z - z) < 0.62)) return;
    const edge = Math.min(x - yard.minX, hill.minX - x, z - 2.9) < 0.63;
    const path = smooth(0.46, 1, wayOff(x, z));
    const patch = smooth(0.28, 0.69, noise(x * 2, z * 2, 64));
    if (rng() > path * (sedge || edge ? 1 : 0.11 + 0.82 * patch)) return;
    const h = range(rng, 0.46, 1.12) * (sedge ? 1.82 : edge ? 1.16 : 0.45 + 0.67 * patch) * (0.5 + path * 0.5);
    plants.push([x, z, h, sedge]);
  };
  for (let i = 0; i < 3550; i++) sow(range(rng, yard.minX - 0.2, hill.minX), range(rng, 3, 17.5), false);
  // The low ledge between stream and bog supports narrow, broken rows of rushes.
  for (let i = 0; i < 155; i++) {
    const x = range(rng, 3.05, 8.11), [near] = banks(x);
    if (noise(x * 2.6, 1, 67) > 0.4) sow(x, near - range(rng, 0, 0.13), true);
  }
  // Separate colonies of rushes, leaving gravel bars and the three digging spots open.
  for (let i = 0; i < 100; i++) {
    const x = range(rng, -4.5, hill.minX), [near, far] = banks(x);
    const z = i < 48 ? (i % 2 ? near - 0.1 : far + 0.14) : i < 72 ? bog.minZ - 0.28 : range(rng, bog.minZ, bog.maxZ);
    const centre = i < 48 ? x : i < 72 ? range(rng, bog.minX, bog.maxX) : (i % 2 ? bog.minX - 0.27 : bog.maxX + 0.27);
    for (let j = 0; j < 8; j++) sow(centre + range(rng, -0.26, 0.26), z + range(rng, -0.2, 0.2), true);
  }
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
  // Both sides take their light from the sky, including the back of the curved blades.
  mat.onBeforeCompile = shader => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader = 'uniform float breeze;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec2 foot = instanceMatrix[3].xz;
      float gust = sin(foot.x * 1.7 + foot.y * .6 + breeze) + .36 * sin(foot.y * 3. + breeze * 2.);
      transformed.x += gust * position.y * position.y * .38;
      #include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const mesh = new InstancedMesh(blades, mat, plants.length);
  const m = new Matrix4(), q = new Quaternion(), up = v3(0, 1, 0);
  const green = new Color(0x53602c), straw = new Color(0x89763b), rush = new Color(0x5c622d);
  plants.forEach(([x, z, h, sedge], i) => {
    const width = range(rng, 0.62, 1.2);
    mesh.setMatrixAt(i, m.compose(v3(x, groundY(x, z), z), q.setFromAxisAngle(up, rng() * 6.3), v3(width, h, width)));
    const tint = (sedge ? rush : green).clone().lerp(straw, rng() ** 3 * 0.65);
    mesh.setColorAt(i, tint.multiplyScalar(range(rng, 0.58, 1.23)));
  });
  mesh.name = 'yard:grass';
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Water rounds and sorts the debris. Gravel gathers in pockets around larger, part-buried stones. */
function streamBed(far: PartBatch, batch: PartBatch): void {
  const rng = mulberry32(4431), pick = (a: number, b: number) => range(rng, a, b);
  const basalt = new Color(0.65, 0.73, 0.75), sandstone = new Color(1.27, 1.03, 0.78);
  const cobble = (x: number, z: number, r: number, into = far) => {
    if (offBog(x, z) < r * 1.2) return;
    const y = groundY(x, z), wet = smooth(0, -0.09, y);
    const tint = basalt.clone().lerp(sandstone, rng()).multiplyScalar(1 - wet * 0.42);
    const shape = jitterGeometry(new IcosahedronGeometry(1, r > 0.085 ? 1 : 0), 0.15, rng);
    shape.scale(r * pick(0.93, 1.3), r * pick(0.39, 0.78), r * pick(0.65, 1));
    into.add('hearthStone', shape, trs(x, y + r * 0.12, z, pick(-0.3, 0.3), rng() * 3, pick(-0.21, 0.21)), { tint, vary: 0.36 });
  };
  for (let i = 0; i < 110; i++) {
    const ford = i < 15, x = ford ? DIGS.fieldstone.x + pick(-0.58, 0.57) : pick(-3.7, 9.1);
    const [near, farBank] = banks(x);
    const z = ford ? DIGS.fieldstone.z + pick(-0.33, 0.38) : (i % 2 ? near + pick(-0.06, 0.29) : farBank - pick(-0.09, 0.32));
    const r = ford ? pick(0.13, 0.22) : 0.045 + 0.235 * rng() ** 2;
    cobble(x, z, r);
    for (let j = 0; j < 6; j++) cobble(x + pick(-0.39, 0.26), z + pick(-0.24, 0.24), pick(0.018, 0.076));
  }
  // The smaller stones of the same beds are scattered along the trampled margins.
  for (let i = 0; i < 540; i++) {
    const x = pick(-3.3, 8.45), z = pick(3.25, 13.46);
    if (wayOff(x, z) < pick(0.28, 1.08)) cobble(x, z, pick(0.009, 0.038), batch);
  }
  // Fine material spreads out in low shelves at the two digging spots.
  for (const clay of [true, false]) {
    const spot = clay ? DIGS.clay : DIGS.sand;
    for (let i = 0; i < 62; i++) cobble(spot.x + pick(-0.78, 0.78), spot.z + pick(-0.42, 0.42), pick(0.015, 0.089));
    for (let i = 0; i < 22; i++) {
      const a = rng() * 6.28, r = Math.sqrt(rng()), x = spot.x + 0.61 * r * Math.cos(a), z = spot.z + 0.3 * r * Math.sin(a);
      const size = pick(0.12, 0.29) * (1.39 - r * 0.66);
      const g = jitterGeometry(new IcosahedronGeometry(size, 1), size * 0.17, rng);
      g.scale(1.28, clay ? 0.52 : 0.32, 0.88);
      batch.add(clay ? 'clay' : 'floor', g, trs(x, groundY(x, z), z, 0, rng() * 3), {
        tint: clay ? new Color(1.45, 2.15, 2.6) : 0x806346, vary: 0.24,
      });
    }
  }
}

/** Stones, timbers and the trees that can be felled: into the workshop's batches, `far` for all that is by the stream and beyond it. */
function inBatches(batch: PartBatch, far: PartBatch): void {
  const rng = mulberry32(8080);

  // A low dry wall along the north side, with the gate in it.
  for (let r = 0; r < 4; r++) for (let x = 3.62 + 0.1 * (r % 2); x < 8.9; x += 0.3) {
    if (x > GATE.x0 - 0.16 && x < GATE.x1 + 0.16) continue;
    batch.add('hearthStone', bevelBox(0.29, 0.17, 0.3 - 0.03 * r, 0.035, 1), trs(x, 0.08 + r * 0.17, GATE.z + range(rng, -0.02, 0.02), range(rng, -0.05, 0.05), range(rng, -0.08, 0.08), range(rng, -0.04, 0.04)), { tint: new Color(1.25, 1.22, 1.15), vary: 0.22 });
  }
  for (const x of [GATE.x0, GATE.x1]) timber(batch, 'oak', v3(x, 0, GATE.z), v3(x, 1.25, GATE.z), 0.13, 0.13, { tint: new Color(1.35, 1.33, 1.28) });
  for (const y of [0.25, 0.55, 0.85, 1.08]) timber(batch, 'timber', v3(GATE.x0 + 0.08, y, GATE.z), v3(GATE.x1 - 0.08, y, GATE.z), 0.03, 0.09, { tint: new Color(1.35, 1.33, 1.28) });
  timber(batch, 'timber', v3(GATE.x0 + 0.1, 0.25, GATE.z + 0.03), v3(GATE.x1 - 0.1, 1.08, GATE.z + 0.03), 0.03, 0.08, { tint: new Color(1.35, 1.33, 1.28) });
  // Posts and a rail where the ground falls away to the west.
  for (let z = 3.6; z < 13.4; z += 1.9) timber(batch, 'timber', v3(-3.62, -0.1, z), v3(-3.6 + range(rng, -0.05, 0.05), 1, z), 0.09, 0.09, { tint: new Color(1.35, 1.33, 1.28) });
  for (const y of [0.5, 0.88]) timber(batch, 'timber', v3(-3.58, y, 3.4), v3(-3.6, y - 0.03, 13.3), 0.05, 0.08, { tint: new Color(1.35, 1.33, 1.28) });
  streamBed(far, batch);
  // Round the bend it is dark: a black sleeve stands just behind the rock of the old drift, where there is no scene.
  const toX = adit.line[3][0] + 0.6, driftZ = adit.line[2][1], midY = adit.floorY + adit.heightM / 2;
  const [wide, high] = [adit.widthM + 0.2, adit.heightM + 0.2];
  const black = (fromX: number, h: number, d: number, y: number, z: number) => batch.add('ash', bevelBox(toX - fromX, h, d, 0), trs((fromX + toX) / 2, y, z), { tint: 0x000000, vary: 0 });
  // The lining is cut aslant, so its north wall ends sooner than its south wall.
  black(adit.linedToX - 0.5, high, 0.04, midY, driftZ - wide / 2);
  black(adit.linedToX + 0.2, high, 0.04, midY, driftZ + wide / 2);
  for (const side of [-1, 1]) black(adit.linedToX - 0.5, 0.04, wide, midY + side * high / 2, driftZ);
  black(toX - 0.04, high, wide, midY, driftZ);
  // The timber frame of the mouth.
  const [, mouthZ] = adit.line[0]!, mx = hill.minX - 0.02;
  for (const s of [-1, 1]) timber(batch, 'oak', v3(mx, -0.05, mouthZ + s * 0.82), v3(mx, 2, mouthZ + s * 0.82), 0.2, 0.18, { tint: new Color(1.2, 1.15, 1.08) });
  // Only the outside frame. Nothing added here narrows the lined passage.
  const seasoned = new Color(1.23, 1.19, 1.12);
  for (const s of [-1, 1]) {
    const z = mouthZ + s * 0.82, outer = mouthZ + s * 1.33;
    // Lagging holds back loose stones where the cut meets the face.
    for (let i = 0; i < 5; i++) {
      const y = 0.1 + i * 0.184;
      timber(batch, 'timber', v3(mx + 0.14, y, z), v3(mx + 0.5, y + s * 0.04, outer + s * (0.72 - i * 0.09)), 0.085, 0.178, { tint: 0xb0a590 });
    }
    timber(batch, 'oak', v3(mx + 0.1, 0, outer), v3(mx + 0.15, 1.09, outer + s * 0.06), 0.12, 0.14, { tint: seasoned });
    timber(batch, 'oak', v3(mx, 1.34, z), v3(mx, 2, outer), 0.15, 0.14, { tint: seasoned });
    batch.add('hearthStone', jitterGeometry(bevelBox(0.34, 0.24, 0.32, 0.04, 1), 0.016, rng), trs(mx, 0.1, z + s * 0.05), { tint: 0xaaa59a });
    for (const y of [0.29, 1.79, 2.08]) {
      const cap = y > 2;
      batch.add('iron', bevelBox(cap ? 0.235 : 0.22, cap ? 0.24 : 0.074, cap ? 0.095 : 0.205, 0.005, 1),
        trs(mx, y, z, 0, 0, s * 0.018), { tint: 0x898076 });
      for (const offset of cap ? [-0.065, 0.065] : [0]) {
        batch.add('iron', new CylinderGeometry(0.016, 0.023, 0.019, 6).rotateZ(Math.PI / 2),
          trs(mx - (cap ? 0.124 : 0.117), y + offset, z), { tint: 0xbcb3a7 });
      }
    }
  }
  timber(batch, 'oak', v3(mx, 2.084, mouthZ - 1.54), v3(mx, 2.084, mouthZ + 1.54), 0.22, 0.216, { tint: seasoned });
  for (let i = 0; i < 3; i++) {
    const y = lintel + 0.26 + i * 0.135;
    timber(batch, 'timber', v3(mx + 0.16, y, mouthZ - 1.27 + 0.12 * i), v3(mx + 0.19, y - 0.016, mouthZ + 1.22 - i * 0.15), 0.14, 0.13, { tint: 0xb8ada4 });
  }
  outcrop(batch);
  bracken(batch);
  // Trees one can fell, each over the stump it leaves.
  const bark: Record<TreeWood, Color> = { larch: new Color(1.15, 0.85, 0.66), ash: new Color(1.3, 1.28, 1.15), oak: new Color(1, 0.9, 0.8) };
  for (const wood of Object.keys(TREES) as TreeWood[]) TREES[wood].forEach(([x, z], n) => {
    const y = groundY(x, z), r = wood === 'larch' ? 0.13 : 0.15;
    const trunk = (from: number, to: number, r0: number, r1: number, lean = 0) => {
      const a = v3(x, y + from, z), b = v3(x + lean, y + to, z);
      far.add('timber', new CylinderGeometry(r0, r1, to - from, 9).rotateZ(Math.PI / 2), alongSegment(a, b), { tint: bark[wood], vary: 0.1 });
    };
    trunk(-0.15, 0.32, r * 1.45, r * 1.12);
    far.part(`tree:${wood}:${n}`, () => {
      trunk(0.32, wood === 'larch' ? 6.5 : 3.2, r * 1.1, wood === 'larch' ? 0.03 : r * 0.75, range(rng, -0.12, 0.12));
      if (wood !== 'larch') for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + n;
        timber(far, 'timber', v3(x, y + 2.5, z), v3(x + Math.cos(a) * 0.95, y + 3.7, z + Math.sin(a) * 0.95), 0.06, 0.06, { tint: bark[wood] });
      }
      // The batch gives a piece one colour, so dark, middle and light leaves are three pieces.
      for (const shade of [0.55, 1, 1.6]) {
        const crown = wood === 'larch' ? needles(230, 7, 1.7, 1.25, LEAF.larch, rng) : leaves(260, 4, LEAF[wood], rng);
        far.add('leaf', crown, trs(x, y, z), { tint: LEAF[wood].clone().multiplyScalar(shade), vary: 0.1 });
      }
    });
  });
}

export interface Yard {
  /** The stream runs. */
  update(dtS: number): void;
}

export function createYard(room: Room, near: PartBatch, far: PartBatch, into: Group): Yard {
  const rng = mulberry32(4242);
  inBatches(near, far);
  // From the smithy's window one sees less far down than from the fence.
  room.sky.material.defines.YARD = 1;
  room.sky.material.needsUpdate = true;
  const floor = new Mesh(ground(), wornGround(room));
  floor.name = 'yard:ground';
  floor.receiveShadow = true;
  const face = new Mesh(hillside(), cliffMaterial(cliffTextures() ?? room.textures.block));
  face.name = 'yard:hillside';
  face.receiveShadow = true;
  const stream = streamSurface(room.textures.water);
  const runs = new Mesh(water(), stream.material);
  runs.receiveShadow = true;
  runs.name = 'yard:stream';
  const breeze = { value: 0 };
  into.add(floor, face, runs, ...conifers(rng), tufts(rng, breeze), buildAdit());
  return {
    update(dtS) {
      stream.update(dtS);
      breeze.value = (breeze.value + dtS * 1.36) % (Math.PI * 2);
    },
  };
}
