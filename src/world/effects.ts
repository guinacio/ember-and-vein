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
  update(dtS: number, timeS: number, fire01: number, bedK: number, airflow01: number, boil01: number, kindling01?: number): void;
  /** docs/18 G4: with `direction`, a stream that way (a grinding wheel's rim); without, a pop up and out (hammer scale). */
  burstSparks(at: Vector3, count: number, tempK: number, direction?: Vector3): void;
}

/** Quench steam. The pool must hold what a full boil spawns over a puff's life. */
export const STEAM = { capacity: 96, perSecond: 50, minLifeS: 1.2, maxLifeS: 2.5 } as const;

export function createEffects(parent: Object3D, steamOrigin: { x: number; y: number; z: number }): Effects {
  const rng = mulberry32(4242);
  const embers = new ParticlePool(128, 'streak', 'fx:embers');
  const flames = new ParticlePool(48, 'flame', 'fx:flames');
  const sparks = new ParticlePool(256, 'streak', 'fx:sparks');
  const steam = new ParticlePool(STEAM.capacity, 'puff', 'fx:steam');
  const haze = new ParticlePool(30, 'puff', 'fx:smoke');
  const dust = new ParticlePool(96, 'puff', 'fx:dust');
  const motes = mulberry32(721);
  for (let i = 0; i < dust.capacity; i++) {
    dust.spawn(motes()*5-2.5, motes()*2.2+.15, motes()*3.6-1.8, 0,0,0, Infinity);
    dust.a[i] = .0015 + motes()*.0026;
  }
  let smokeAcc = 0;
  parent.add(dust.mesh, haze.mesh, flames.mesh, embers.mesh, sparks.mesh, steam.mesh);

  const c: RGB = { r: 0, g: 0, b: 0 };
  let emberAcc = 0;
  let flameAcc = 0;
  let steamAcc = 0;
  const fire = HEARTH.fire;

  const update: Effects['update'] = (dt, t, fire01, bedK, air, boil, kindling = 0) => {
    const d = Math.min(dt, 0.05);
    const heat = fire01 * Math.min(1, Math.max(0, (bedK - 750) / 600));

    // Drifting motes catch the cool window spill and the warmer updraft.
    for (let i = 0; i < dust.count; i++) {
      const x = dust.pos[3*i]!;
      const z = dust.pos[3*i+2]!;
      const warm = heat * Math.exp(-((x-fire.x)**2 + (z-fire.z)**2));
      const cool = Math.max(0, -x*.4) * Math.exp(-((z-.6)**2));
      const phase = t*.5+i;
      dust.setVisual(i, 0,0,0, .63+warm, .58, .5+cool, (.06+warm*.43+cool*.33)*(.6+.4*Math.sin(phase)), dust.a[i]!);
      dust.pos[3*i]! += d*.035*Math.sin(phase);
      dust.pos[3*i+1] = .15 + ((dust.pos[3*i+1]! - .15 + d*(.018+.09*warm)) % 2.2);
    }
    dust.commit();

    smokeAcc += d * fire01 * (9 - 4 * Math.min(1,air));
    while (smokeAcc >= 1) {
      smokeAcc--;
      haze.spawn(fire.x + (motes()-.5)*.28, fire.y+.04, fire.z+(motes()-.5)*.25,
        (motes()-.5)*.13, .37+.24*heat+.17*air, -.05, 1.5);
    }
    for (let i = 0; i < haze.count;) {
      haze.age[i]! += d;
      const k = haze.age[i]! / haze.life[i]!;
      if (k >= 1) { haze.kill(i); continue; }
      for (let j = i*3; j < i*3+3; j++) haze.pos[j]! += d*haze.vel[j]!;
      haze.setVisual(i, 0, .1, 0, .21, .17, .14, .044*Math.sin(k*Math.PI), .07+.2*k);
      i++;
    }
    haze.commit();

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
      embers.setVisual(i, -v[i * 3]! * 0.018, -v[i * 3 + 1]! * 0.018, -v[i * 3 + 2]! * 0.018, c.r * 2.2 * tw, c.g * 2.2 * tw, c.b * 2.2 * tw, fade, 0.0024);
      i++;
    }
    embers.commit();

    // --- flame licks: short, soft, bright tongues over the hottest coals, and tall yellow ones while kindling burns.
    flameAcc += d * (heat * (22 + 30 * air) + kindling * 55);
    while (flameAcc >= 1) {
      flameAcc -= 1;
      const r = Math.sqrt(rng()) * 0.15;
      const a = rng() * Math.PI * 2;
      const i = flames.spawn(fire.x + Math.cos(a) * r, fire.y - 0.01, fire.z + Math.sin(a) * r * 0.8, 0, 0.23 + rng() * 0.26 + air * 0.44 + kindling * 0.3, 0, 0.25 + rng() * (0.3 + 0.35 * kindling));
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
      v[i * 3 + 1]! += (air * 1.4 + heat * .6 + kindling * .9) * d;
      p[i * 3 + 1]! += v[i * 3 + 1]! * d;
      p[i * 3]! += vx * d;
      p[i * 3 + 2]! += vz * d;
      const k = age / life;
      blackbodyRGB(Math.max(900, bedK + 120, 1650 * kindling) * (1 - 0.25 * k), c);
      const a = Math.sin(Math.PI * k) * .39 * (0.5 + 0.5 * flames.a[i]!) * Math.max(fire01, kindling);
      const len = 0.06 + 0.1 * (1 - k) + air * 0.06 + kindling * 0.1;
      flames.setVisual(i, -vx * .18, -len, -vz * .18, c.r * 0.7, c.g * 0.6, c.b * 0.5, a, (0.043 + 0.02 * kindling) * (1 - 0.85 * k) + 0.007);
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
        steamOrigin.x + (rng() - 0.5) * 0.036,
        steamOrigin.y + 0.02,
        steamOrigin.z + (rng() - 0.5) * 0.036,
        (rng() - 0.5) * 0.15,
        0.52 + rng() * 0.51 + boil * 0.58,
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
      const alpha = Math.min(1, age * 4) * (1 - k) * (1 - k) * 0.073 * steam.a[i]!;
      const rise = Math.min(.21, age * .9);
      steam.setVisual(i, .018*Math.sin(6*t + 15*age), -rise, 0, .53, .51, .47, alpha, .016 + k * .19);
      i++;
    }
    steam.commit();
  };

  const burstSparks: Effects['burstSparks'] = (at, count, tempK, direction) => {
    const n = Math.min(count, sparks.capacity);
    const length = direction ? Math.hypot(direction.x, direction.y, direction.z) : 0;
    if (direction && length > 1e-9) {
      // A grinding stream: fast along the rim's motion, fanned a little, the colour of hot swarf.
      const dx = direction.x / length, dy = direction.y / length, dz = direction.z / length;
      for (let s = 0; s < n; s++) {
        const speed = 2.5 + rng() * 3;
        const fan = 0.22;
        const i = sparks.spawn(at.x, at.y, at.z,
          (dx + (rng() - 0.5) * fan) * speed, (dy + (rng() - 0.5) * fan) * speed, (dz + (rng() - 0.5) * fan) * speed,
          0.15 + rng() * 0.45);
        if (i < 0) break;
        sparks.a[i] = Math.max(1100, tempK + rng() * 150);
      }
      return;
    }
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
