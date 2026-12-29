/**
 * The cot the smith sleeps on: an oak frame, a tick stuffed with straw, a wool blanket that hangs over the side, and a pillow
 * long slept flat. All of it is one draw in painted colours, so what shows the stuff is its shape and its uneven tone.
 */
import * as THREE from 'three';
import { fbm } from '../textures';
import { still } from './merge';

const OAK = new THREE.Color(0x46341f), TICK = new THREE.Color(0x8b7d5f), STRIPE = new THREE.Color(0x5d5a50), LINEN = new THREE.Color(0xa99d84);
const WOOL = new THREE.Color(0x5b4a3a), MADDER = new THREE.Color(0x4a251c), PALE = new THREE.Color(0x83715a), STRAW = new THREE.Color(0x7d6432);
const TONED = new THREE.MeshStandardMaterial();

const wrapped = (v: number) => v - Math.floor(v);
/** From 0 to 1, in patches about `m` across. */
const patchy = (x: number, y: number, m: number, seed: number) => fbm(wrapped(x / (8 * m)), wrapped(y / (8 * m)), 8, 8, 3, seed);
const smooth = THREE.MathUtils.smoothstep;

/** Gives every point its colour, which may depend on where it lies. */
function toned(geometry: THREE.BufferGeometry, colourAt: (p: THREE.Vector3, into: THREE.Color) => void): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const at = geometry.getAttribute('position'), rgb = new Float32Array(at.count * 3), p = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    colourAt(p.fromBufferAttribute(at, i), c);
    c.toArray(rgb, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geometry.deleteAttribute('uv');
  return new THREE.Mesh(geometry, TONED);
}

/** A hewn piece of the frame, longest along `along`, its grain that way. */
function wood(size: readonly [number, number, number], at: readonly [number, number, number], along: 'x' | 'y' | 'z', seed: number) {
  const cuts = size.map((m) => Math.max(2, Math.round(m / 0.045)));
  const geometry = new THREE.BoxGeometry(...size, cuts[0], cuts[1], cuts[2]), points = geometry.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)], length = { x, y, z }[along];
    const off = 0.007 * (patchy(length, seed, 0.12, seed) - 0.5);
    points.setXYZ(i, along === 'x' ? x : x * (1 + off / size[0]), along === 'y' ? y : y * (1 + (2 * off) / size[1]), along === 'z' ? z : z * (1 + (2 * off) / size[2]));
  }
  geometry.computeVertexNormals();
  geometry.translate(...at);
  return toned(geometry, (p, c) => {
    const [length, side] = along === 'x' ? [p.x, p.y + p.z] : along === 'y' ? [p.y, p.x + p.z] : [p.z, p.x + p.y];
    c.copy(OAK).multiplyScalar(0.55 + 0.95 * patchy(length * 0.12, side, 0.012, seed) + 0.25 * patchy(length, side, 0.1, seed + 1));
  });
}

/** A stuffed bag, `l` by `w` and `h` thick, its middle at the origin. `firm`: how far out it stays thick, 2 for a ball. */
function stuffed(l: number, h: number, w: number, firm: number, lumps: number, seed: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(2, 2, 2, 24, 4, 16), at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    // Thick in the middle, drawn in to a seam all round, with four corners.
    const full = Math.sqrt(Math.max(0, 1 - Math.abs(x) ** firm) * Math.max(0, 1 - Math.abs(z) ** firm)), belly = 1 - 0.05 * y * y;
    const uneven = lumps * (patchy(x * l, z * w, 0.07, seed) - 0.5) * full;
    at.setXYZ(i, (x * l * belly) / 2, ((y * h) / 2) * (0.14 + 0.86 * full) + uneven * (y > 0 ? 1 : 0), (z * w * belly) / 2);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A sheet, `at` from 0 to 1 along it and across. */
function sheet(along: number, across: number, at: (u: number, v: number, into: THREE.Vector3) => void): THREE.BufferGeometry {
  const pos: number[] = [], index: number[] = [], p = new THREE.Vector3();
  for (let i = 0; i <= along; i++) for (let k = 0; k <= across; k++) {
    at(i / along, k / across, p);
    pos.push(p.x, p.y, p.z);
    if (i === along || k === across) continue;
    const a = i * (across + 1) + k, b = a + 1, d = a + across + 1;
    index.push(a, d, b, b, d, d + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** `l` along x with the head at the low end, `w` along z with the room at the low side; the tick's top is `topY` above the floor. */
export function makeCot(l: number, w: number, topY: number): THREE.Group {
  const parts = [
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => wood([0.075, 0.37, 0.07], [x * (l / 2 - 0.04), 0.185, z * (w / 2 - 0.04)], 'y', 3 + x + 5 * z))),
    ...[-1, 1].map((z) => wood([l - 0.11, 0.09, 0.035], [0, 0.3, z * (w / 2 - 0.045)], 'x', 17 + z)),
    ...[-1, 1].map((x) => wood([0.035, 0.09, w - 0.1], [x * (l / 2 - 0.045), 0.3, 0], 'z', 27 + x)),
  ];
  // Slept hollow down its middle.
  const hollow = (x: number, z: number) => -0.022 * smooth(1 - Math.abs(z) / (w / 2), 0, 0.8) * smooth(1 - Math.abs(x) / (l / 2), 0, 0.5);
  const tick = stuffed(l - 0.05, 0.13, w - 0.05, 7, 0.03, 41), points = tick.getAttribute('position');
  for (let i = 0; i < points.count; i++) if (points.getY(i) > 0) points.setY(i, points.getY(i) + hollow(points.getX(i), points.getZ(i)));
  tick.computeVertexNormals();
  parts.push(toned(tick.translate(0, topY - 0.065, 0), (p, c) => {
    c.copy(TICK).lerp(STRIPE, 0.7 * smooth(Math.cos((p.z / 0.062) * Math.PI * 2), 0.55, 0.8)).multiplyScalar(0.65 + 0.7 * patchy(p.x, p.z, 0.05, 43));
  }));
  // Straw comes out at a seam by the head.
  for (let i = 0; i < 6; i++) {
    const stalk = new THREE.BoxGeometry(0.003, 0.0015, 0.03 + 0.05 * wrapped(i * 0.37)).rotateX(-0.9 + 0.7 * wrapped(i * 0.61)).rotateY(2.2 * (wrapped(i * 0.77) - 0.5));
    parts.push(toned(stalk.translate(-l / 2 + 0.1 + 0.05 * wrapped(i * 0.29), topY - 0.07, -w / 2 + 0.01), (_, c) => void c.copy(STRAW)));
  }

  const pillow = stuffed(0.3, 0.12, w - 0.14, 2.6, 0.03, 51), soft = pillow.getAttribute('position');
  // A head has lain in it, and more to one side.
  for (let i = 0; i < soft.count; i++) if (soft.getY(i) > 0) soft.setY(i, soft.getY(i) - 0.045 * Math.exp(-((soft.getX(i) / 0.08) ** 2 + ((soft.getZ(i) - 0.03) / 0.12) ** 2)));
  pillow.computeVertexNormals();
  parts.push(toned(pillow.rotateY(0.07).translate(-l / 2 + 0.18, topY + 0.03, 0.01), (p, c) => void c.copy(LINEN).multiplyScalar((0.5 + 0.55 * patchy(p.x, p.z, 0.05, 53)) * (0.65 + 0.35 * smooth(p.y, topY, topY + 0.06)))));

  // The blanket: tucked in by the wall, over the tick, and down the side toward the room in folds that open toward the hem.
  const headX = -l / 2 + 0.4, footX = l / 2 - 0.015, edge = w / 2 - 0.012, flat = 2 * edge - 0.055, hang = 0.24;
  const folds = (x: number) => 0.55 * Math.sin(x * 21 + 1.3 * Math.sin(x * 5)) + 0.45 * Math.sin(x * 34 + 2);
  const blanket = sheet(64, 36, (u, v, p) => {
    const skew = 0.05 * (v - 0.4) * (1 - u), x = headX + (footX - headX) * u + skew, run = v * (flat + hang * (0.9 + 0.12 * Math.sin(x * 4.1)));
    const down = Math.max(0, run - flat), z = edge - 0.03 - Math.min(run, flat);
    const wrinkle = 0.02 * (patchy(x * 0.7 + z * 0.5, z - x * 0.6, 0.06, 61) - 0.5);
    // The turned-down end is double.
    const double = 0.013 * (1 - smooth(u, 0.13, 0.16));
    const top = topY + 0.014 + double + hollow(x, z) + wrinkle;
    // Round the edge in a quarter circle, then down.
    const r = 0.035, turn = Math.min(down / r, Math.PI / 2), falls = Math.max(0, down - (r * Math.PI) / 2);
    const opens = smooth(falls, 0, 0.17);
    p.set(x + 0.012 * opens * Math.cos(x * 21), top - r * (1 - Math.cos(turn)) - falls, z - r * Math.sin(turn) - double - 0.004 - opens * (0.02 + 0.024 * folds(x)));
  });
  parts.push(toned(blanket, (p, c) => {
    const u = (p.x - headX) / (footX - headX), stripe = Math.max(smooth(0.045 - Math.abs(u - 0.8), 0, 0.006), smooth(0.014 - Math.abs(u - 0.71), 0, 0.006), smooth(0.014 - Math.abs(u - 0.89), 0, 0.006));
    c.copy(WOOL).lerp(MADDER, 0.85 * stripe).lerp(PALE, 0.75 * (1 - smooth(u, 0.13, 0.16)));
    // Little light gets into the folds.
    const inFold = smooth(topY - 0.02 - p.y, 0, 0.12) * (0.5 - 0.5 * folds(p.x));
    c.multiplyScalar((0.7 + 0.6 * patchy(p.x * 3, p.z + p.y, 0.03, 63)) * (1 - 0.6 * inFold));
  }));
  return still(parts);
}
