/** Small vectors as plain arrays, and the one source of chance in the hill: a hash, so that it is always the same hill. */
import type { Vec3 } from '../contracts/rock';

export type Quat = readonly [number, number, number, number];

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3) => Math.sqrt(dot(a, a));
export const distance = (a: Vec3, b: Vec3) => length(sub(a, b));
export const unit = (a: Vec3): Vec3 => {
  const l = length(a);
  return l > 1e-12 ? scale(a, 1 / l) : [0, 1, 0];
};
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const clamp01 = (v: number) => clamp(v, 0, 1);

export const turned = (q: Quat, v: Vec3): Vec3 => {
  const t = scale(cross([q[0], q[1], q[2]], v), 2);
  return add(add(v, t, q[3]), cross([q[0], q[1], q[2]], t));
};
export const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
/** Turns `q` further by the spin `w` (rad/s) for `s` seconds. */
export const spun = (q: Quat, w: Vec3, s: number): Quat => {
  const h = s / 2;
  const r = [
    q[0] + h * (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]), q[1] + h * (w[1] * q[3] + w[2] * q[0] - w[0] * q[2]),
    q[2] + h * (w[2] * q[3] + w[0] * q[1] - w[1] * q[0]), q[3] - h * (w[0] * q[0] + w[1] * q[1] + w[2] * q[2]),
  ] as const;
  const l = 1 / Math.sqrt(r[0] ** 2 + r[1] ** 2 + r[2] ** 2 + r[3] ** 2);
  return [r[0] * l, r[1] * l, r[2] * l, r[3] * l];
};

/** 0..1, always the same for the same whole numbers. */
export function chance(a: number, b = 0, c = 0, d = 0): number {
  let h = 0x9e3779b9;
  for (const v of [a, b, c, d]) {
    h = Math.imul(h ^ (v | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}
/** Between two numbers, by `chance`. */
export const between = ([min, max]: readonly [number, number], at01: number) => min + (max - min) * at01;
