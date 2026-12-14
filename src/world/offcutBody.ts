/**
 * Strike v2 phase C: the physics and the life of an offcut, a piece that fell off the bar (docs/17 §4.6).
 * Pure numbers, no three, so node can test it. `offcut.ts` draws it.
 *
 * It is not a physics engine. A parted end mostly drops: one body falls under gravity from where it left the bar,
 * with only a small push along the bar toward the end it fell from, onto whatever is under it. That is the anvil's
 * face, step or horn, its body's flanks and feet, or the stump's top, or the floor (`restHeightAt`), taken under the
 * piece's whole length (`groundUnder`): a piece with any part over the face lies on the face. On the anvil it lies
 * where it lands; on the floor it bounces once or twice, damped, then rests. It never passes into the anvil or the
 * stump: a move that would carry it into their column below its top is not made, and it slides straight down the
 * side instead. Its heat falls exponentially toward the room's; it is removed after its lifetime, or a little after
 * it is cool.
 */
import { TEMP_K } from '../contracts/constants';
import { ANVIL, ANVIL_BODY, ANVIL_GEOMETRY } from './layout';

export const OFFCUT = {
  /** m/s². */
  gravity: 9.81,
  /** Share of the fall speed kept by a bounce on the floor. */
  restitution: 0.38,
  /** Below this speed a bounce is a rest (m/s). */
  minBounceMps: 0.5,
  maxBounces: 2,
  /** Share of the sideways speed kept by a bounce. */
  skid: 0.5,
  /**
   * Speed of the push along the bar toward the end it fell from, for a level bar (m/s). Small, so it drops nearly
   * straight: from the anvil's height it travels some 5 cm before it lands and well under 10 cm in all.
   */
  pushMps: 0.12,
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

/** Height (m) of the top of whatever lies under the world point (x, z): floor 0, or a surface above it. */
export type Ground = (x: number, z: number) => number;

/** Whether (bx, bz), from the body's centre line, lies inside its section at `t` of the way from level `a` to `b`. */
function inSection(a: BodyLevel, b: BodyLevel, t: number, bx: number, bz: number): boolean {
  // The mesh runs each corner's vertices straight from level to level, so the half-sides and the radius interpolate.
  const r = a.r + (b.r - a.r) * t;
  const hx = a.hx + (b.hx - a.hx) * t;
  const hz = a.hz + (b.hz - a.hz) * t;
  const qx = Math.abs(bx) - hx;
  const qz = Math.abs(bz) - hz;
  if (qx > r || qz > r) return false;
  return qx <= 0 || qz <= 0 || qx * qx + qz * qz <= r * r;
}

interface BodyLevel { y: number; hx: number; hz: number; r: number }
/** The body's levels as the loft draws them (`loftRoundedRects` clamps the radius the same way). */
const BODY: readonly BodyLevel[] = ANVIL_BODY.levels.map((lv) => {
  const r = Math.min(lv.r, lv.w / 2 - 1e-4, lv.d / 2 - 1e-4);
  return { y: lv.y, hx: lv.w / 2 - r, hz: lv.d / 2 - r, r };
});

/**
 * The height above the stump's top of the anvil body over (bx, bz), from its centre line: the highest height whose
 * section holds the point (the body as a solid column from there down), or -1 beside it.
 */
function bodyTopAt(bx: number, bz: number): number {
  for (let k = BODY.length - 2; k >= 0; k--) {
    const a = BODY[k]!;
    const b = BODY[k + 1]!;
    // From the top of this stretch down: the first height in, refined between it and the one above it.
    const steps = 8;
    for (let n = steps; n >= 0; n--) {
      if (!inSection(a, b, n / steps, bx, bz)) continue;
      if (n === steps) return b.y;
      let lo = n / steps;
      let hi = (n + 1) / steps;
      for (let i = 0; i < 12; i++) {
        const t = (lo + hi) / 2;
        if (inSection(a, b, t, bx, bz)) lo = t;
        else hi = t;
      }
      return a.y + (b.y - a.y) * lo;
    }
  }
  return -1;
}

/** Linear interpolation of the horn's axis height and radius at anvil-local x, or null off the horn. */
function hornAt(lx: number): { axisY: number; radius: number } | null {
  const h = ANVIL_GEOMETRY.horn;
  for (let i = 0; i + 1 < h.length; i++) {
    const a = h[i]!;
    const b = h[i + 1]!;
    // Samples run from the step toward the tip, x decreasing.
    if (lx <= a.x && lx >= b.x) {
      const t = a.x === b.x ? 0 : (a.x - lx) / (a.x - b.x);
      return { axisY: a.axisY + (b.axisY - a.axisY) * t, radius: a.radius + (b.radius - a.radius) * t };
    }
  }
  return null;
}

/**
 * The smithy's ground for an offcut at one point: the anvil's face, step and horn tops (the horn's round at that z),
 * the body's top there (its flanks and feet, `ANVIL_BODY`) and the stump's top (out to its foot's radius) where nothing
 * higher stands over them, else the floor. Each is taken as a solid column from the floor up to its top, so a piece
 * beside one can never get under an overhang such as the horn.
 */
export const restHeightAt: Ground = (x, z) => {
  const g = ANVIL_GEOMETRY;
  const faceY = g.origin[1];
  const lx = x - g.origin[0];
  const lz = z - g.origin[2];
  const az = Math.abs(lz);
  let top = 0;
  const sx = x - ANVIL.x;
  const sz = z - ANVIL.z;
  if (sx * sx + sz * sz <= ANVIL.stumpFootRadius * ANVIL.stumpFootRadius) top = ANVIL.stumpTopY;
  const body = bodyTopAt(lx - ANVIL_BODY.centreX, lz);
  if (body >= 0) top = Math.max(top, ANVIL.stumpTopY + body);
  if (lx >= g.face.x0 && lx <= g.face.x1 && az <= g.face.halfWidth) top = Math.max(top, faceY);
  if (lx >= g.step.x0 && lx <= g.step.x1 && az <= g.step.halfWidth) top = Math.max(top, faceY + g.step.topY);
  const horn = hornAt(lx);
  if (horn && az <= horn.radius) top = Math.max(top, faceY + horn.axisY + Math.sqrt(horn.radius * horn.radius - lz * lz));
  return top;
};

/**
 * The ground under a piece `lengthM` long lying along the floor-plane direction (ux, uz), its centre at (x, z): the
 * highest of `ground` along its length and across its width (`halfWidthM` either side), so a piece whose centre is
 * past an edge but whose length lies over a higher top lands on that top, and one on the floor never lies into a
 * column. A direction of no length (an upright bar) reads the centre alone.
 */
export function groundUnder(lengthM: number, ux: number, uz: number, halfWidthM: number, ground: Ground = restHeightAt): Ground {
  const n = Math.hypot(ux, uz);
  if (!(n > 1e-6)) return ground;
  const ax = ux / n;
  const az = uz / n;
  const samples = 9;
  return (x, z) => {
    let top = -Infinity;
    for (let i = 0; i < samples; i++) {
      const s = (i / (samples - 1) - 0.5) * lengthM;
      for (const w of [-halfWidthM, 0, halfWidthM]) {
        top = Math.max(top, ground(x + ax * s - az * w, z + az * s + ax * w));
      }
    }
    return top;
  };
}

export interface OffcutBody {
  /** Centre of the piece (m), floor at y = 0. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Half the piece's thickness: its centre rests this far above the surface under it. */
  halfT: number;
  /** Where the centre rests at its present x, z: the surface under it plus `halfT`. */
  restY: number;
  /** Where it started, so the tipping toward flat can follow the fall. */
  startY: number;
  bounces: number;
  /** Seconds since it left the bar. */
  ageS: number;
  /** Seconds after which it first landed; -1 while it falls. */
  landedS: number;
  tempK: number;
  startK: number;
}

/** Seconds a body takes to fall from `heightM` above its rest to that rest. */
export function fallTimeS(heightM: number): number {
  return Math.sqrt((2 * Math.max(0, heightM)) / OFFCUT.gravity);
}

/**
 * A body leaving the bar at (x, y, z), pushed along (px, pz): the bar's unit axis toward the end it fell from,
 * projected onto the floor plane (so its length is at most 1, and 0 for an upright bar). If the bar holds it below
 * the surface under it, it starts on that surface.
 */
export function createBody(
  x: number, y: number, z: number, px: number, pz: number, thicknessM: number, tempK: number, ground: Ground = restHeightAt,
): OffcutBody {
  const halfT = thicknessM / 2;
  const restY = ground(x, z) + halfT;
  const startY = Math.max(y, restY);
  // One that starts on its surface has landed already, and lies there.
  const lying = startY <= restY;
  return {
    x, y: startY, z, vx: lying ? 0 : px * OFFCUT.pushMps, vy: 0, vz: lying ? 0 : pz * OFFCUT.pushMps,
    halfT, restY, startY, bounces: 0, ageS: 0, landedS: lying ? 0 : -1, tempK, startK: tempK,
  };
}

/** Advance by `dtS`: fall, bounce, rest, cool. In place; allocation-free. */
export function stepBody(b: OffcutBody, dtS: number, ground: Ground = restHeightAt): void {
  if (!(dtS > 0)) return;
  b.ageS += dtS;
  b.tempK = bodyTempK(b.startK, b.ageS);
  if (atRest(b)) return;
  b.vy -= OFFCUT.gravity * dtS;
  if (b.vx !== 0 || b.vz !== 0) {
    const nx = b.x + b.vx * dtS;
    const nz = b.z + b.vz * dtS;
    // A surface above where it is now is a side it would go into: it stops there and drops down that side instead.
    if (ground(nx, nz) + b.halfT > b.y) {
      b.vx = 0;
      b.vz = 0;
    } else {
      b.x = nx;
      b.z = nz;
    }
  }
  b.y += b.vy * dtS;
  const base = ground(b.x, b.z);
  b.restY = base + b.halfT;
  if (b.y > b.restY) return;
  b.y = b.restY;
  if (b.landedS < 0) b.landedS = b.ageS;
  // It bounces only on the floor; on the anvil or the stump it lies where it lands.
  if (base <= 0 && b.bounces < OFFCUT.maxBounces && -b.vy > OFFCUT.minBounceMps) {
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

/**
 * Seconds until a freshly made body first lands: the free fall from its start to the surface it comes down on. That
 * surface is found by running a copy forward (its push can carry it over an edge before it lands).
 */
export function landingS(b: Readonly<OffcutBody>, ground: Ground = restHeightAt): number {
  const probe: OffcutBody = { ...b };
  const dt = 1 / 480;
  for (let i = 0; i < 480 * 5 && probe.landedS < 0; i++) stepBody(probe, dt, ground);
  return fallTimeS(b.startY - probe.restY);
}

/** How far the fall has tipped the piece toward lying flat, 0 at the bar, 1 once it has landed. */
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
