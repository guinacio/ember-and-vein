/**
 * Strike v2 phase C: the physics and the life of an offcut, a piece that fell off the bar (docs/17 §4.6).
 * Pure numbers, no three, so node can test it. `offcut.ts` draws it.
 *
 * It is not a physics engine: one body falling under gravity onto a flat floor, one or two damped bounces, then
 * rest; its heat falls exponentially toward the room's; and it is removed after its lifetime, or a little after it
 * is cool.
 */
import { TEMP_K } from '../contracts/constants';

export const OFFCUT = {
  /** m/s². */
  gravity: 9.81,
  /** Share of the fall speed kept by a bounce. */
  restitution: 0.38,
  /** Below this speed a bounce is a rest (m/s). */
  minBounceMps: 0.5,
  maxBounces: 2,
  /** Share of the sideways speed kept by a bounce. */
  skid: 0.5,
  /** Sideways speed it leaves the bar with, clear of the anvil (m/s). */
  kickMps: 1.1,
  /** Time constant of the cooling, in air (s). */
  coolTauS: 14,
  /** It no longer glows, and is soon removed, below this (K). */
  coolK: 600,
  /** How long it lies once dark before it goes (s). */
  coolGraceS: 6,
  /** It goes after this, however warm (s). */
  lifeS: 30,
  /** The fade that ends its life (s). */
  fadeS: 2,
  /** Most at once: the oldest goes first. */
  maxLive: 4,
} as const;

export interface OffcutBody {
  /** Centre of the piece (m), floor at y = 0. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Where the centre rests: half the piece's thickness. */
  restY: number;
  /** Where it started, so the tipping toward flat can follow the fall. */
  startY: number;
  bounces: number;
  /** Seconds since it left the bar. */
  ageS: number;
  /** Seconds after which it first touched the floor; -1 while it falls. */
  landedS: number;
  tempK: number;
  startK: number;
}

/** Seconds a body takes to fall from `heightM` above its rest to the floor. */
export function fallTimeS(heightM: number): number {
  return Math.sqrt((2 * Math.max(0, heightM)) / OFFCUT.gravity);
}

/** A body leaving the bar at (x, y, z) with the sideways kick (kx, kz), a unit direction on the floor plane. */
export function createBody(x: number, y: number, z: number, kx: number, kz: number, thicknessM: number, tempK: number): OffcutBody {
  const restY = thicknessM / 2;
  const startY = Math.max(y, restY);
  return {
    x, y: startY, z, vx: kx * OFFCUT.kickMps, vy: 0, vz: kz * OFFCUT.kickMps,
    restY, startY, bounces: 0, ageS: 0, landedS: -1, tempK, startK: tempK,
  };
}

/** Advance by `dtS`: fall, bounce, rest, cool. In place; allocation-free. */
export function stepBody(b: OffcutBody, dtS: number): void {
  if (!(dtS > 0)) return;
  b.ageS += dtS;
  b.tempK = bodyTempK(b.startK, b.ageS);
  if (b.vy === 0 && b.y <= b.restY) return; // at rest
  b.vy -= OFFCUT.gravity * dtS;
  b.x += b.vx * dtS;
  b.z += b.vz * dtS;
  b.y += b.vy * dtS;
  if (b.y > b.restY) return;
  b.y = b.restY;
  if (b.landedS < 0) b.landedS = b.ageS;
  if (b.bounces < OFFCUT.maxBounces && -b.vy > OFFCUT.minBounceMps) {
    b.vy = -b.vy * OFFCUT.restitution;
    b.vx *= OFFCUT.skid;
    b.vz *= OFFCUT.skid;
    b.bounces++;
  } else {
    b.vy = 0;
    b.vx = 0;
    b.vz = 0;
  }
}

export const atRest = (b: Readonly<OffcutBody>): boolean => b.vy === 0 && b.y <= b.restY;

/** How far the fall has tipped the piece toward lying flat, 0 at the bar, 1 once it has touched the floor. */
export function tilt01(b: Readonly<OffcutBody>): number {
  if (b.landedS >= 0) return 1;
  const span = b.startY - b.restY;
  return span > 1e-6 ? Math.min(1, Math.max(0, 1 - (b.y - b.restY) / span)) : 1;
}

/** Surface heat (K) `ageS` after leaving the bar at `startK`: exponential toward ambient. */
export function bodyTempK(startK: number, ageS: number): number {
  const from = Math.max(startK, TEMP_K.ambient);
  return TEMP_K.ambient + (from - TEMP_K.ambient) * Math.exp(-Math.max(0, ageS) / OFFCUT.coolTauS);
}

/** When the piece starts to fade (s): after `lifeS`, or `coolGraceS` after it is cool, whichever is first. */
export function fadeStartS(startK: number): number {
  const excess = Math.max(startK, TEMP_K.ambient) - TEMP_K.ambient;
  const coolAt = excess > OFFCUT.coolK - TEMP_K.ambient
    ? OFFCUT.coolTauS * Math.log(excess / (OFFCUT.coolK - TEMP_K.ambient))
    : 0;
  return Math.min(OFFCUT.lifeS, coolAt + OFFCUT.coolGraceS);
}

/** Opacity 0..1 at `ageS`: 1 until the fade starts, then down to 0 over `fadeS`. 0 means it is gone. */
export function opacity(startK: number, ageS: number): number {
  const from = fadeStartS(startK);
  return Math.min(1, Math.max(0, 1 - (ageS - from) / OFFCUT.fadeS));
}
