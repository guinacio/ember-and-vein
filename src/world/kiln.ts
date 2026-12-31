/** Fired and unfired shapes share a profile, including the four lifts of hand-packed clay. */
import { BufferAttribute, LatheGeometry, Vector2 } from 'three';

export const CLAMP_R = 0.92, CLAMP_H = 0.95;
export const TOP_M = 1.34;
const TAU = 2 * Math.PI;
const { sin, cos } = Math;

export function coverRadius(a: number, up: number): number {
  const uneven = 0.012 * sin(7 * a + 3 * up) + 0.009 * cos(13 * a - up) + 0.008 * sin(23 * a + up * 8);
  return CLAMP_R * (1 + uneven - 0.04 * sin(up * 11) ** 2) * Math.sqrt(1 - up ** 2);
}

/** A skirt of loose earth below a compressed shoulder, blackened in the hollow left by the post. */
export function earthCover() {
  const levels = [0, 0.1, 0.24, 0.4, 0.53, 0.66, 0.78, 0.88, 0.94, 0.98, 0.995, 1];
  const cover = new LatheGeometry(levels.map((u) => new Vector2(coverRadius(0, u), u * CLAMP_H)), 32);
  const p = cover.getAttribute('position'), col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const up = levels[i % levels.length]!, a = Math.floor(i / levels.length) * TAU / 32;
    const r = coverRadius(a, up);
    const hollow = up > 0.99, patch = sin(8 * a + 4 * up) * cos(27 * up + 3 * a);
    const tone = hollow ? 0.19 : (0.58 + Math.min(0.55, up * 2)) * (1 + patch * 0.25);
    col.set([tone, tone, tone * (0.9 + 0.1 * patch)], i * 3);
    p.setXYZ(i, -r * sin(a), up * CLAMP_H + (hollow ? -0.055 : 0.019 * patch * Math.min(1, up * 6)), -r * cos(a));
  }
  cover.setAttribute('color', new BufferAttribute(col, 3));
  cover.computeVertexNormals();
  return cover;
}

const courses = [
  [[0.42, 0], [0.414, 0.13], [0.397, 0.28], [0.375, 0.31]],
  [[0.375, 0.31], [0.384, 0.34], [0.343, 0.6], [0.321, 0.64]],
  [[0.321, 0.64], [0.333, 0.665], [0.292, 0.93], [0.267, 0.97]],
  [[0.267, 0.97], [0.276, 0.99], [0.235, 1.245], [0.25, 1.285], [0.235, TOP_M - 0.01]],
] as const;

/** A separate removable breast fills the arc below the first joint on the working side. */
export function shaftLift(lift: number, part: 'whole' | 'back' | 'breast' = 'whole') {
  const profile = courses[lift]!.map(([r, y]) => new Vector2(r, y));
  const top = profile.at(-1)!.y, last = lift === 3;
  profile.push(new Vector2(0.155, top + (last ? 0.01 : 0)), new Vector2(0.156, top - 0.055));
  const gap = TAU * 3 / 32;
  const breast = part === 'breast', back = part === 'back';
  const wall = new LatheGeometry(profile, breast ? 6 : back ? 26 : 32,
    breast ? Math.PI - gap : back ? Math.PI + gap : 0, breast ? 2 * gap : back ? TAU - 2 * gap : TAU);
  const p = wall.getAttribute('position'), colour = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(x, z);
    const rim = i % profile.length >= profile.length - 2;
    const press = sin(5 * a + y * 4) + 0.6 * sin(13 * a - y * 2) + 0.41 * cos(23 * a + 11 * y);
    const scale = rim ? 1 : 1 + 0.032 * press + (breast ? 0.028 : 0);
    p.setXYZ(i, x * scale, y + Math.min(y, 1) * (0.016 * sin(3 * a + y) + 0.008 * press), z * scale);
    const soot = rim ? 0.23 : last && y > 1.28 ? 0.66 : 1;
    const shade = soot * (i % profile.length === 0 ? 0.63 : 1) * (1 + 0.12 * press);
    colour.set([shade, shade * 0.95, shade * 0.9], i * 3);
  }
  wall.setAttribute('color', new BufferAttribute(colour, 3));
  wall.computeVertexNormals();
  return wall;
}
