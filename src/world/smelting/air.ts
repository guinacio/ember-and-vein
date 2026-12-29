/** Smoke, flame, sparks and runs of slag over the smelter's fires. One pool of each for the whole yard, and one light. */
import * as THREE from 'three';
import { blackbodyRGB, ParticlePool, type RGB } from '../../render';
import { mulberry32 } from '../rng';

export type SmokeKind = 'white' | 'yellow' | 'blue' | 'brown';
/** Colour, opacity and how wide it grows. */
const SMOKE: Readonly<Record<SmokeKind, readonly [number, number, number, number, number]>> = {
  white: [0.72, 0.73, 0.72, 0.15, 0.5],
  yellow: [0.5, 0.43, 0.25, 0.14, 0.42],
  blue: [0.36, 0.44, 0.58, 0.06, 0.26],
  brown: [0.3, 0.26, 0.21, 0.1, 0.35],
};
const KINDS: readonly SmokeKind[] = ['white', 'yellow', 'blue', 'brown'];
export type FlameHue = 'dull' | 'yellow' | 'blue' | 'white';
const FLAME: Readonly<Record<FlameHue, readonly [number, number, number]>> = {
  dull: [0.75, 0.16, 0.03], yellow: [2.6, 1.25, 0.22], blue: [0.7, 0.55, 2.4], white: [5, 3.6, 1.7],
};
const HUES: readonly FlameHue[] = ['dull', 'yellow', 'blue', 'white'];

export interface YardAir {
  /** Puffs a second from about here. */
  smoke(kind: SmokeKind, x: number, y: number, z: number, perS: number, dtS: number, spreadM?: number): void;
  flame(hue: FlameHue, x: number, y: number, z: number, height01: number, dtS: number, radiusM?: number): void;
  sparks(x: number, y: number, z: number, count: number, kelvin: number, speed?: number): void;
  /** Firelight on what stands round, the strongest asked for in a frame. */
  light(x: number, y: number, z: number, strength: number): void;
  update(dtS: number, timeS: number): void;
}

export function createYardAir(scene: THREE.Object3D): YardAir {
  const rng = mulberry32(6151);
  const smoke = new ParticlePool(260, 'puff', 'smelt:smoke');
  const flames = new ParticlePool(180, 'flame', 'smelt:flames');
  const sparks = new ParticlePool(200, 'streak', 'smelt:sparks');
  scene.add(smoke.mesh, flames.mesh, sparks.mesh);
  // Always there, dark when nothing burns: the number of lights in a scene must not change.
  const lamp = new THREE.PointLight(0xff8a3c, 0, 6, 1.8);
  scene.add(lamp);
  const asked = { x: 0, y: 0, z: 0, strength: 0 };
  const c: RGB = { r: 0, g: 0, b: 0 };
  /** How many come out this frame, fairly rounded. */
  const count = (perS: number, dtS: number) => Math.floor(perS * Math.min(dtS, 0.1) + rng());

  return {
    smoke(kind, x, y, z, perS, dtS, spreadM = 0.1) {
      for (let n = count(perS, dtS); n > 0; n--) {
        const i = smoke.spawn(x + (rng() - 0.5) * 2 * spreadM, y, z + (rng() - 0.5) * 2 * spreadM, 0.1 + rng() * 0.12, 0.35 + rng() * 0.3, 0.05 * (rng() - 0.5), 4 + rng() * 3);
        if (i < 0) return;
        smoke.a[i] = KINDS.indexOf(kind);
        smoke.b[i] = 0.7 + 0.6 * rng();
      }
    },
    flame(hue, x, y, z, height01, dtS, radiusM = 0.1) {
      for (let n = count(48 * height01, dtS); n > 0; n--) {
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * radiusM;
        const i = flames.spawn(x + Math.sin(a) * r, y, z + Math.cos(a) * r, 0, 0.5 + 1.1 * height01 + 0.4 * rng(), 0, 0.35 + 0.3 * rng());
        if (i < 0) return;
        flames.a[i] = HUES.indexOf(hue);
        flames.b[i] = height01;
      }
    },
    sparks(x, y, z, howMany, kelvin, speed = 1) {
      for (let n = 0; n < howMany; n++) {
        const a = rng() * Math.PI * 2, out = speed * (0.4 + 1.4 * rng());
        const i = sparks.spawn(x, y, z, Math.sin(a) * out, speed * (0.3 + 1.6 * rng()), Math.cos(a) * out, 0.35 + 0.5 * rng());
        if (i < 0) return;
        sparks.a[i] = kelvin;
      }
    },
    light(x, y, z, strength) {
      if (strength > asked.strength) Object.assign(asked, { x, y, z, strength });
    },
    update(dtS, timeS) {
      const dt = Math.min(dtS, 0.1);
      for (let i = 0; i < smoke.count;) {
        const k = (smoke.age[i]! += dt) / smoke.life[i]!;
        if (k >= 1) { smoke.kill(i); continue; }
        for (let j = 0; j < 3; j++) smoke.pos[i * 3 + j]! += smoke.vel[i * 3 + j]! * dt;
        const [r, g, b, alpha, wide] = SMOKE[KINDS[smoke.a[i]!]!];
        smoke.setVisual(i, 0, 0.12, 0, r, g, b, alpha * Math.min(1, k * 8) * (1 - k), wide * smoke.b[i]! * (0.25 + 0.75 * k));
        i++;
      }
      smoke.commit();
      for (let i = 0; i < flames.count;) {
        const k = (flames.age[i]! += dt) / flames.life[i]!;
        if (k >= 1) { flames.kill(i); continue; }
        flames.pos[i * 3 + 1]! += flames.vel[i * 3 + 1]! * dt;
        const [r, g, b] = FLAME[HUES[flames.a[i]!]!], tall = flames.b[i]!;
        flames.setVisual(i, 0.02 * Math.sin(9 * timeS + i), -(0.12 + 0.3 * tall) * (1 - 0.5 * k), 0, r, g, b, 0.5 * Math.sin(Math.PI * Math.min(1, k + 0.15)), 0.085 * (1 - 0.7 * k) * (0.6 + 0.6 * tall));
        i++;
      }
      flames.commit();
      for (let i = 0; i < sparks.count;) {
        const k = (sparks.age[i]! += dt) / sparks.life[i]!;
        if (k >= 1) { sparks.kill(i); continue; }
        const { pos: p, vel: v } = sparks;
        v[i * 3 + 1]! -= 9.81 * dt;
        for (let j = 0; j < 3; j++) p[i * 3 + j]! += v[i * 3 + j]! * dt;
        if (p[i * 3 + 1]! < 0.01) { p[i * 3 + 1] = 0.01; v[i * 3 + 1]! *= -0.3; }
        blackbodyRGB(sparks.a[i]! * (1 - 0.35 * k), c);
        sparks.setVisual(i, -v[i * 3]! * 0.02, -v[i * 3 + 1]! * 0.02, -v[i * 3 + 2]! * 0.02, 1.5 * c.r, 1.5 * c.g, 1.5 * c.b, 1 - k * k, 0.0022);
        i++;
      }
      sparks.commit();
      lamp.intensity += (asked.strength * (1 + 0.08 * Math.sin(17 * timeS) + 0.06 * Math.sin(29 * timeS)) - lamp.intensity) * Math.min(1, dt * 8);
      if (asked.strength > 0) lamp.position.set(asked.x, asked.y, asked.z);
      asked.strength = 0;
    },
  };
}
