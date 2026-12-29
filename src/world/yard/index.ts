/**
 * The yard (docs/02 §5): worn ground between the door, the workplaces, the stream and the adit; the hillside; the wood's
 * edge beyond the water. Stone and timber go into the workshop's own batch, so the yard adds few draw calls.
 */
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, Quaternion, Vector2, Vector3,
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
  [Math.max(bog.maxZ + 0.04, 13.8 + 0.6 * (noise(x * 1.5, 2, 41) - 0.5)), 14.97 + 0.7 * (noise(x * 1.5, 9, 43) - 0.5)];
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
const XS = joined([-18, -14, -12, -10, -8.5, -7, -6, -5], lines(-4, hill.minX + 0.7, 0.32, [-3.5, bog.minX, bog.maxX, 3.5, hill.minX]), lines(bog.minX - 0.6, bog.minX, 0.15, []), lines(bog.maxX, bog.maxX + 0.6, 0.15, []));
const ZS = joined(lines(-5, bog.minZ, 0.32, [door.minZ + 0.5]), lines(bog.minZ - 0.6, bog.minZ, 0.15, []), lines(bog.minZ, bog.maxZ, 0.32, []), lines(bog.maxZ, 15.2, 0.1, []), lines(15.2, 24, 0.32, []));

function ground(): BufferGeometry {
  const xs = XS, zs = ZS;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = [];
  const grass = new Color(0.78, 0.86, 0.62), dry = new Color(1.05, 0.95, 0.66), earth = new Color(2.05, 1.38, 1.02), gravel = new Color(2.1, 1.75, 1.6), mud = new Color(0.62, 0.4, 0.3), turf = new Color(0.67, 0.6, 0.45), c = new Color();
  for (const z of zs) for (const x of xs) {
    pos.push(x, groundY(x, z), z);
    uv.push(x / 2.2, z / 2.2);
    const n = noise(x, z, 11);
    c.copy(grass).lerp(dry, smooth(0.45, 0.7, n));
    c.lerp(earth, (1 - smooth(0.25, 0.95, wayOff(x, z) + 0.7 * (n - 0.5))) * 0.95);
    const [near, far] = banks(x), rough = 0.5 * (noise(x * 4, z * 4, 13) - 0.5);
    c.lerp(gravel, smooth(near - 0.1, near + 0.25, z + rough) * (1 - smooth(far - 0.3, far + 0.15, z + rough)) * 0.8);
    // Round the bog, and between it and the stream, the ground is black and wet.
    c.lerp(mud, (1 - smooth(0.1, 0.75, offBog(x, z) + 1.4 * (noise(x * 2.4, z * 2.4, 15) - 0.5))) * (1 - smooth(near, near + 0.2, z)) * 0.95);
    // The turf that creeps in over the bog's rim (`render/rock/material.ts`) comes from here: at the rim it has the same colour.
    c.lerp(turf, (1 - smooth(0.05, 0.5, offBog(x, z) + 0.9 * (noise(x * 4.3, z * 4.3, 17) - 0.4))) * (1 - smooth(near - 0.1, near + 0.1, z)));
    c.multiplyScalar(0.92 + 0.3 * (noise(x * 3, z * 3, 5) - 0.5));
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
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The hill's west face, leaning back and broken, with the adit's mouth in it and turf along its top. */
function hillside(): BufferGeometry {
  const [, mouthZ] = adit.line[0]!;
  const [z0, z1] = [mouthZ - adit.widthM / 2, mouthZ + adit.widthM / 2], top = adit.floorY + adit.heightM;
  const zs = lines(hill.minZ, hill.maxZ + 6, 0.24, [z0, z1]), ys = lines(0, 9.2, 0.25, [top]);
  const pos: number[] = [], col: number[] = [], uv: number[] = [], index: number[] = [];
  const rock = new Color(0.86, 0.85, 0.82), rust = new Color(1.05, 0.78, 0.56), turf = new Color(0.44, 0.5, 0.3), c = new Color();
  ys.forEach((y, r) => {
    for (const z of zs) {
      const n = noise(z * 1.7, y * 1.7 + 40, 21), beds = noise(z * 0.4, y * 5, 23);
      // Never out into the yard, and flush with the lining at the mouth.
      const atMouth = Math.min(1, Math.hypot(Math.max(z0 - z, 0, z - z1), Math.max(0, y - top)) / 0.8);
      const x = hill.minX + 0.02 + atMouth * (0.5 * n + 0.22 * beds + 0.14 * noise(z * 4, y * 5, 27)) + 0.16 * Math.max(0, y - 1.5) + 1.6 * Math.max(0, y - 6);
      pos.push(x, r === 0 ? -0.05 : y + (y > 7 ? 0.8 * (noise(z, 7, 29) - 0.5) : 0), z);
      uv.push(z / 2.2, (y + 0.4 * x) / 2.2);
      c.copy(rock).lerp(rust, smooth(0.6, 0.75, noise(z * 0.8, y * 0.7, 31)) * 0.6).lerp(turf, Math.max(smooth(5.4, 7, y + 2 * n), smooth(0.62, 0.74, n) * 0.5));
      col.push(c.r, c.g, c.b);
    }
  });
  for (let r = 0; r < ys.length - 1; r++) for (let i = 0; i < zs.length - 1; i++) {
    const z = (zs[i]! + zs[i + 1]!) / 2;
    if (z > z0 && z < z1 && ys[r + 1]! <= top) continue;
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
    side.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(out).normalize().multiplyScalar(size * 0.42);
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
  return { p: v3(Math.cos(a) * r, from + (height - from) * up - 0.25 * r, Math.sin(a) * r), out, size: range(rng, 0.42, 0.72) * (0.5 + 0.6 * t), shade: 0.45 + 0.75 * (r / (radius * (0.06 + 0.94 * t))) };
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
  const shape = mergeGeometries([trunk, needles(230, 7.2, 0.7, 1.35, new Color(0.026, 0.044, 0.022), rng)]);
  const wood = Array.from({ length: 58 }, () => {
    const x = range(rng, -7, 11), z = 16.9 + 7 * Math.sqrt(rng());
    return v3(x, groundY(x, Math.min(z, 24)) - 0.1, z);
  });
  const onHill = Array.from({ length: 20 }, () => v3(range(rng, 12.6, 17), 8.1, range(rng, -5, 22)));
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

/** Tufts of grass and nettles where nobody walks. */
function tufts(rng: () => number): InstancedMesh {
  const blades: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, h = range(rng, 0.1, 0.24), lean = range(rng, 0.05, 0.14), w = 0.008;
    const g = new BufferGeometry();
    const [c, s] = [Math.cos(a), Math.sin(a)];
    g.setAttribute('position', new Float32BufferAttribute([-s * w + c * 0.02, 0, c * w + s * 0.02, s * w + c * 0.02, 0, -c * w + s * 0.02, c * lean, h, s * lean], 3));
    // Lit as the ground is, whichever way a blade faces.
    g.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    blades.push(g);
  }
  const at: [number, number][] = [];
  while (at.length < 560) {
    const x = range(rng, yard.minX - 0.2, hill.minX), z = range(rng, 3, 17.5);
    const inBog = x > bog.minX - 0.15 && x < bog.maxX + 0.15 && z > bog.minZ - 0.15 && z < bog.maxZ + 0.15;
    const inStream = z > 13.7 && z < 15;
    // Thick along the walls and the hill's foot.
    const edge = Math.min(x - yard.minX, hill.minX - x, z - 2.9) < 0.6;
    if (!inBog && !inStream && wayOff(x, z) > 0.8 && (edge || rng() < 0.55)) at.push([x, z]);
  }
  const meadow = at.length;
  // Sedge, taller and yellower, wherever the ground is wet: round the bog and along the banks. None where one digs.
  while (at.length < meadow + 200) {
    const byBog = at.length % 3 > 0, x = byBog ? range(rng, bog.minX - 0.6, bog.maxX + 0.6) : range(rng, -4.5, hill.minX), [near, far] = banks(x);
    const z = byBog ? range(rng, bog.minZ - 0.6, bog.maxZ) : rng() < 0.4 ? near - range(rng, 0, 0.12) : far + range(rng, -0.05, 0.3);
    const off = offBog(x, z);
    if (off > 0.06 && (!byBog || off < 0.15 + 0.4 * rng()) && noise(x * 3, z * 3, 17) > 0.5 && wayOff(x, z) > 0.45 && Math.abs(x - DIGS.sand.x) > 0.7 && Math.abs(x - DIGS.clay.x) > 0.7) at.push([x, z]);
  }
  const mesh = new InstancedMesh(mergeGeometries(blades), new MeshStandardMaterial({ color: 0x434c28, roughness: 1, side: DoubleSide }), at.length);
  const m = new Matrix4(), q = new Quaternion(), up = v3(0, 1, 0);
  at.forEach(([x, z], i) => {
    const s = range(rng, 0.7, 1.7), sedge = i >= meadow;
    mesh.setMatrixAt(i, m.compose(v3(x, groundY(x, z), z), q.setFromAxisAngle(up, rng() * 6.3), v3(s, sedge ? s * 1.5 : s, s)));
    mesh.setColorAt(i, new Color().setRGB(range(rng, 0.7, 1.2) * (sedge ? 1.5 : 1), range(rng, 0.8, 1.15), range(rng, 0.6, 1) * (sedge ? 0.7 : 1)));
  });
  mesh.name = 'yard:grass';
  mesh.computeBoundingSphere();
  return mesh;
}

/** Stones, timbers and the trees that can be felled: into the workshop's batches, `far` for all that is by the stream and beyond it. */
function inBatches(batch: PartBatch, far: PartBatch): void {
  const rng = mulberry32(8080);
  const stone = (x: number, y: number, z: number, size: number, tint: Color | number = new Color(1.25, 1.22, 1.15)) =>
    far.add('hearthStone', bevelBox(size * 1.4, size * 0.75, size, size * 0.2, 1), trs(x, y, z, range(rng, -0.2, 0.2), rng() * 3, range(rng, -0.2, 0.2)), { tint, vary: 0.2 });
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
  // The stream's stones, more where they are gathered.
  for (let i = 0; i < 60; i++) {
    const near = i < 18, x = near ? DIGS.fieldstone.x + range(rng, -0.6, 0.6) : range(rng, -3.4, 8.9);
    const [bankN, bankF] = banks(x);
    const z = near ? DIGS.fieldstone.z + range(rng, -0.35, 0.3) : (i % 2 ? bankN + range(rng, 0, 0.25) : bankF - range(rng, 0, 0.32));
    stone(x, groundY(x, z) + 0.02, z, range(rng, 0.09, near ? 0.24 : 0.2));
  }
  // The dug bank of clay, and the spit of sand.
  for (let i = 0; i < 7; i++) batch.add('clay', jitterGeometry(new IcosahedronGeometry(range(rng, 0.14, 0.24), 1), 0.03, rng).scale(1.3, 0.5, 1), trs(DIGS.clay.x + range(rng, -0.45, 0.45), 0.02, DIGS.clay.z + range(rng, -0.12, 0.18), 0, rng() * 3), { tint: new Color(1.5, 2.3, 3), vary: 0.12 });
  batch.add('floor', jitterGeometry(new IcosahedronGeometry(0.6, 2), 0.03, rng).scale(1, 0.1, 0.5), trs(DIGS.sand.x, 0, DIGS.sand.z), { tint: 0xb09468 });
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
  timber(batch, 'oak', v3(mx, 2.08, mouthZ - 1.1), v3(mx, 2.08, mouthZ + 1.1), 0.22, 0.22, { tint: new Color(1.2, 1.15, 1.08) });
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
  const floor = new Mesh(ground(), room.mats.ground);
  floor.name = 'yard:ground';
  floor.receiveShadow = true;
  const face = new Mesh(hillside(), cliffMaterial(cliffTextures() ?? room.textures.block));
  face.name = 'yard:hillside';
  face.receiveShadow = true;
  const ripples = room.textures.water.clone();
  ripples.repeat.set(9, 1.2);
  const runs = new Mesh(
    water(),
    new MeshStandardMaterial({ color: 0x27343a, vertexColors: true, roughness: 0.12, normalMap: ripples, normalScale: new Vector2(0.35, 0.35), envMapIntensity: 0.9, transparent: true, opacity: 0.82 }),
  );
  runs.name = 'yard:stream';
  into.add(floor, face, runs, ...conifers(rng), tufts(rng), buildAdit());
  return {
    update(dtS) {
      ripples.offset.x = (ripples.offset.x + dtS * 0.22) % 1;
    },
  };
}
