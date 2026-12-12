/**
 * Particle effects: hearth embers and flame licks, ballistic spark bursts, quench steam.
 * All pooled; no allocation per frame.
 */
import type { Object3D, Vector3 } from 'three';
import { blackbodyRGB, ParticlePool, type RGB } from '../render';
import { HEARTH, TUB } from './layout';
import { mulberry32 } from './rng';

const GRAVITY = -9.81;

export interface Effects {
  update(dtS: number, timeS: number, fire01: number, bedK: number, airflow01: number, boil01: number): void;
  burstSparks(at: Vector3, count: number, tempK: number): void;
}

/** Quench steam. The pool must hold what a full boil spawns over a puff's life. */
export const STEAM = { capacity: 96, perSecond: 50, minLifeS: 1.2, maxLifeS: 2.5 } as const;

export function createEffects(parent: Object3D, steamOrigin: { x: number; y: number; z: number }): Effects {
  const rng = mulberry32(4242);
  const embers = new ParticlePool(128, 'streak', 'fx:embers');
  const flames = new ParticlePool(48, 'streak', 'fx:flames');
  const sparks = new ParticlePool(256, 'streak', 'fx:sparks');
  const steam = new ParticlePool(STEAM.capacity, 'puff', 'fx:steam');
  parent.add(flames.mesh, embers.mesh, sparks.mesh, steam.mesh);

  const c: RGB = { r: 0, g: 0, b: 0 };
  let emberAcc = 0;
  let flameAcc = 0;
  let steamAcc = 0;
  const fire = HEARTH.fire;

  const update: Effects['update'] = (dt, t, fire01, bedK, air, boil) => {
    const d = Math.min(dt, 0.05);
    const heat = fire01 * Math.min(1, Math.max(0, (bedK - 750) / 600));

    // --- embers: rise on the draught, drift on a cheap curl, cool to ash.
    emberAcc += d * heat * (6 + 40 * air * air);
    while (emberAcc >= 1) {
      emberAcc -= 1;
      const i = embers.spawn(
        fire.x + (rng() - 0.5) * 0.3,
        fire.y + 0.02,
        fire.z + (rng() - 0.5) * 0.3,
        (rng() - 0.5) * 0.3,
        0.5 + rng() * 0.8 + air * 1.2,
        (rng() - 0.5) * 0.3,
        1.2 + rng() * 1.8,
      );
      if (i >= 0) {
        embers.a[i] = 1300 + rng() * 350;
        embers.b[i] = rng() * 100;
      }
    }
    for (let i = 0; i < embers.count; ) {
      embers.age[i]! += d;
      const life = embers.life[i]!;
      const age = embers.age[i]!;
      if (age >= life) {
        embers.kill(i);
        continue;
      }
      const seed = embers.b[i]!;
      const p = embers.pos;
      const v = embers.vel;
      v[i * 3]! += Math.sin(t * 2.3 + seed + p[i * 3 + 1]! * 5) * 0.9 * d;
      v[i * 3 + 2]! += Math.cos(t * 1.9 + seed * 1.7 + p[i * 3 + 1]! * 4) * 0.9 * d;
      v[i * 3 + 1]! += (0.6 + air * 0.8 - v[i * 3 + 1]! * 0.6) * d;
      p[i * 3]! += v[i * 3]! * d;
      p[i * 3 + 1]! += v[i * 3 + 1]! * d;
      p[i * 3 + 2]! += v[i * 3 + 2]! * d;
      const k = age / life;
      blackbodyRGB(embers.a[i]! * (1 - 0.45 * k), c);
      const tw = 0.75 + 0.25 * Math.sin(t * 20 + seed * 7);
      const fade = (1 - k) * Math.min(1, age * 8);
      embers.setVisual(i, -v[i * 3]! * 0.04, -v[i * 3 + 1]! * 0.04, -v[i * 3 + 2]! * 0.04, c.r * 2.2 * tw, c.g * 2.2 * tw, c.b * 2.2 * tw, fade, 0.0035);
      i++;
    }
    embers.commit();

    // --- flame licks: short, soft, bright tongues over the hottest coals.
    flameAcc += d * heat * (22 + 30 * air);
    while (flameAcc >= 1) {
      flameAcc -= 1;
      const r = Math.sqrt(rng()) * 0.15;
      const a = rng() * Math.PI * 2;
      const i = flames.spawn(fire.x + Math.cos(a) * r, fire.y - 0.01, fire.z + Math.sin(a) * r * 0.8, 0, 0.35 + rng() * 0.35 + air * 0.6, 0, 0.25 + rng() * 0.3);
      if (i >= 0) {
        flames.a[i] = 1 - r / 0.16;
        flames.b[i] = rng() * Math.PI * 2;
      }
    }
    for (let i = 0; i < flames.count; ) {
      flames.age[i]! += d;
      const life = flames.life[i]!;
      const age = flames.age[i]!;
      if (age >= life) {
        flames.kill(i);
        continue;
      }
      const p = flames.pos;
      const v = flames.vel;
      // Shared rising plume with individual eddies. Narrow as the gas cools.
      const phase = t * 8 - age * 12 + flames.b[i]!;
      const drift = .09 * Math.sin(t * 4.3) + .14 * Math.sin(phase);
      const vx = drift - (p[i * 3]! - fire.x) * (1 + air);
      const vz = .12 * Math.cos(phase) - (p[i * 3 + 2]! - fire.z) * 1.5;
      v[i * 3 + 1]! += (air * 1.4 + heat * .6) * d;
      p[i * 3 + 1]! += v[i * 3 + 1]! * d;
      p[i * 3]! += vx * d;
      p[i * 3 + 2]! += vz * d;
      const k = age / life;
      blackbodyRGB(Math.max(900, bedK + 120) * (1 - 0.25 * k), c);
      const a = Math.sin(Math.PI * k) * 0.16 * (0.5 + 0.5 * flames.a[i]!) * fire01;
      const len = 0.06 + 0.1 * (1 - k) + air * 0.06;
      flames.setVisual(i, -vx * .18, -len, -vz * .18, c.r * 0.7, c.g * 0.6, c.b * 0.5, a, 0.038 * (1 - 0.85 * k) + 0.005);
      i++;
    }
    flames.commit();

    // --- sparks: ballistic with drag, bounce once off the floor, cool as they fly.
    for (let i = 0; i < sparks.count; ) {
      sparks.age[i]! += d;
      const life = sparks.life[i]!;
      const age = sparks.age[i]!;
      if (age >= life) {
        sparks.kill(i);
        continue;
      }
      const p = sparks.pos;
      const v = sparks.vel;
      const drag = 1 - 1.2 * d;
      v[i * 3]! *= drag;
      v[i * 3 + 2]! *= drag;
      v[i * 3 + 1]! = v[i * 3 + 1]! * drag + GRAVITY * d;
      p[i * 3]! += v[i * 3]! * d;
      p[i * 3 + 1]! += v[i * 3 + 1]! * d;
      p[i * 3 + 2]! += v[i * 3 + 2]! * d;
      if (p[i * 3 + 1]! < 0.005 && v[i * 3 + 1]! < 0) {
        p[i * 3 + 1] = 0.005;
        v[i * 3 + 1]! *= -0.3;
        v[i * 3]! *= 0.5;
        v[i * 3 + 2]! *= 0.5;
      }
      const k = age / life;
      blackbodyRGB(sparks.a[i]! * (1 - 0.35 * k), c);
      const g = 1.7 * (1 - k * k);
      sparks.setVisual(i, -v[i * 3]! * 0.02, -v[i * 3 + 1]! * 0.02, -v[i * 3 + 2]! * 0.02, c.r * g, c.g * g, c.b * g, 1, 0.0013);
      i++;
    }
    sparks.commit();

    // --- steam: buoyant puffs from the water surface, growing and thinning.
    steamAcc += d * boil * STEAM.perSecond;
    while (steamAcc >= 1) {
      steamAcc -= 1;
      const i = steam.spawn(
        steamOrigin.x + (rng() - 0.5) * 0.2,
        steamOrigin.y + 0.02,
        steamOrigin.z + (rng() - 0.5) * 0.2,
        (rng() - 0.5) * 0.15,
        0.4 + rng() * 0.5 + boil * 0.5,
        (rng() - 0.5) * 0.15,
        STEAM.minLifeS + rng() * (STEAM.maxLifeS - STEAM.minLifeS),
      );
      if (i >= 0) steam.a[i] = 0.5 + boil * 0.5;
    }
    for (let i = 0; i < steam.count; ) {
      steam.age[i]! += d;
      const life = steam.life[i]!;
      const age = steam.age[i]!;
      if (age >= life) {
        steam.kill(i);
        continue;
      }
      const p = steam.pos;
      const v = steam.vel;
      v[i * 3]! += Math.sin(t * 1.3 + i) * 0.12 * d;
      v[i * 3 + 1]! *= 1 - 0.5 * d;
      p[i * 3]! += v[i * 3]! * d;
      p[i * 3 + 1]! += v[i * 3 + 1]! * d;
      p[i * 3 + 2]! += v[i * 3 + 2]! * d;
      const k = age / life;
      const alpha = Math.min(1, age * 4) * (1 - k) * (1 - k) * 0.16 * steam.a[i]!;
      steam.setVisual(i, 0, 0, 0, 0.5, 0.52, 0.56, alpha, 0.04 + k * 0.22);
      i++;
    }
    steam.commit();
  };

  const burstSparks: Effects['burstSparks'] = (at, count, tempK) => {
    const n = Math.min(count, sparks.capacity);
    for (let s = 0; s < n; s++) {
      const a = rng() * Math.PI * 2;
      const up = 0.2 + rng() * 0.9;
      const speed = 1.2 + rng() * rng() * 4.5;
      const h = Math.sqrt(1 - Math.min(0.95, up * up * 0.5));
      const i = sparks.spawn(at.x, at.y + 0.01, at.z, Math.cos(a) * h * speed, up * speed, Math.sin(a) * h * speed, 0.25 + rng() * 0.75);
      if (i < 0) break;
      sparks.a[i] = Math.max(1100, tempK + 80 + rng() * 120);
    }
  };

  return { update, burstSparks };
}

export const STEAM_ORIGIN = { x: TUB.x, y: TUB.waterY, z: TUB.z };
