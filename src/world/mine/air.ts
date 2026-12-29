/**
 * What moves in the mine's air (docs/02 §6.3): dust and chips from a blow, grit from a roof that is working, drips, smoke
 * under the roof, flames and sparks. All of it is pooled and starts and stops with its cause. Dust is lit by the lamp:
 * where no light falls, none is seen.
 */
import * as THREE from 'three';
import type { RockAir, RockSnapshot, Vec3 } from '../../contracts/rock';
import { ParticlePool, type ParticleLook } from '../../render';
import { mulberry32 } from '../rng';

const GRAVITY = -9.81;

export interface MineAir {
  readonly group: THREE.Group;
  /** Dust thrown up by a blow or a fall, `amount01` of the most there can be, drifting from the face along `out`. */
  puff(at: Vec3, out: Vec3, amount01: number, colour?: number): void;
  /** Stone splinters that fly off and fall. */
  chips(at: Vec3, out: Vec3, count: number): void;
  sparks(at: Vec3, out: Vec3, count: number): void;
  /** `floorY`: where drips and chips end, near enough. `lit`: the brightness of the lamp at a point, about 0..1. */
  update(dtS: number, timeS: number, now: Pick<RockSnapshot, 'dust' | 'drips' | 'fires'> & { air: RockAir; eye: THREE.Vector3; floorY: number; lampAt: THREE.Vector3; lamp01: number }): void;
}

export function createMineAir(): MineAir {
  const random = mulberry32(88);
  const group = new THREE.Group();
  group.name = 'mine:air';
  const pool = (capacity: number, look: ParticleLook, name: string) => {
    const made = new ParticlePool(capacity, look, `mine:${name}`);
    group.add(made.mesh);
    return made;
  };
  const dust = pool(150, 'puff', 'dust'), grit = pool(120, 'streak', 'grit'), sparks = pool(64, 'streak', 'sparks');
  const smoke = pool(70, 'puff', 'smoke'), flames = pool(64, 'flame', 'flames');
  const around = () => random() - 0.5;
  const tint = new THREE.Color();
  let gritOwed = 0, dripOwed = 0, smokeOwed = 0, flameOwed = 0;

  /** Runs a pool one step on; `draw` shows a particle at its age 0..1, or says it is over. */
  const run = (one: ParticlePool, dtS: number, fall: number, drag: number, draw: (i: number, k: number) => boolean | void) => {
    const keep = Math.exp(-drag * dtS);
    for (let i = 0; i < one.count;) {
      one.age[i]! += dtS;
      const k = one.age[i]! / one.life[i]!;
      if (k >= 1) {
        one.kill(i);
        continue;
      }
      one.vel[i * 3 + 1]! += fall * dtS;
      for (let c = i * 3; c < i * 3 + 3; c++) one.pos[c]! += (one.vel[c]! *= keep) * dtS;
      if (draw(i, k) === false) one.kill(i);
      else i++;
    }
    one.commit();
    // Kept in the picture with nothing in it, so that its shader is there before the first one is needed.
    one.mesh.visible = true;
  };

  return {
    group,
    puff([x, y, z], out, amount01, colour = 0xb0a48e) {
      tint.setHex(colour);
      const count = Math.round(3 + 24 * amount01);
      for (let n = 0; n < count; n++) {
        const speed = (0.25 + 0.9 * random()) * (0.4 + amount01);
        const i = dust.spawn(x + around() * (0.1 + 0.5 * amount01), y + around() * (0.1 + 0.3 * amount01), z + around() * (0.1 + 0.5 * amount01),
          out[0] * speed + around() * 0.5, out[1] * speed + around() * 0.4, out[2] * speed + around() * 0.5, 1.2 + random() * (1.5 + 4 * amount01));
        if (i < 0) return;
        dust.a[i] = 0.05 + (0.1 + 0.24 * random()) * (0.4 + amount01);
        dust.b[i] = tint.getHex();
      }
    },
    chips([x, y, z], out, count) {
      for (let n = 0; n < count; n++) {
        const speed = 1 + 2.4 * random();
        const i = grit.spawn(x, y, z, out[0] * speed + around() * 1.8, out[1] * speed + random() * 1.4, out[2] * speed + around() * 1.8, 0.7 + 0.4 * random());
        if (i < 0) return;
        grit.a[i] = 0.003 + 0.006 * random();
        grit.b[i] = 0;
      }
    },
    sparks([x, y, z], out, count) {
      for (let n = 0; n < count; n++) {
        const speed = 1.5 + 3.5 * random();
        sparks.spawn(x, y, z, out[0] * speed + around() * 3, out[1] * speed + around() * 3, out[2] * speed + around() * 3, 0.15 + 0.3 * random());
      }
    },
    update(dtS, timeS, { dust: working, drips, fires, air, eye, floorY, lampAt, lamp01 }) {
      const dt = Math.min(dtS, 0.05);
      const lit = (one: ParticlePool, i: number) => {
        const dx = one.pos[i * 3]! - lampAt.x, dy = one.pos[i * 3 + 1]! - lampAt.y, dz = one.pos[i * 3 + 2]! - lampAt.z;
        return 0.03 + (lamp01 * 0.75) / (0.55 + dx * dx + dy * dy + dz * dz);
      };
      // A working roof lets grit go in trickles, not evenly.
      for (const { at, amount01 } of working) {
        gritOwed += dt * amount01 * (10 + 26 * Math.max(0, Math.sin(timeS * 1.9 + at[0] * 3)));
        for (; gritOwed >= 1; gritOwed--) {
          const [x, z] = [at[0] + around() * 0.5, at[2] + around() * 0.5];
          const i = grit.spawn(x, at[1] - 0.02, z, 0, -0.2, 0, 0.9);
          if (i >= 0) grit.a[i] = 0.002 + 0.004 * random() * amount01;
          if (random() < 0.18 * amount01) {
            const p = dust.spawn(x, at[1] - 0.08, z, around() * 0.05, -0.12, around() * 0.05, 3 + 2 * random());
            if (p >= 0) {
              dust.a[p] = 0.07 + 0.12 * random();
              dust.b[p] = 0xb0a48e;
            }
          }
        }
      }
      dripOwed += dt * drips.length * 0.45;
      for (; dripOwed >= 1; dripOwed--) {
        const [x, y, z] = drips[Math.floor(random() * drips.length)]!;
        const i = grit.spawn(x, y, z, 0, 0, 0, 1);
        if (i >= 0) {
          grit.a[i] = 0.003;
          grit.b[i] = 1;
        }
      }
      run(grit, dt, GRAVITY, 0, (i) => {
        if (grit.pos[i * 3 + 1]! < floorY - 1.5) return false;
        const light = lit(grit, i), wet = grit.b[i] === 1;
        grit.setVisual(i, 0, -grit.vel[i * 3 + 1]! * 0.012, 0, light * (wet ? 0.7 : 0.75), light * (wet ? 0.8 : 0.66), light * (wet ? 0.9 : 0.5), 0.9, grit.a[i]!);
        return true;
      });
      run(sparks, dt, GRAVITY, 0.5, (i, k) => {
        const v = sparks.vel;
        sparks.setVisual(i, -v[i * 3]! * 0.012, -v[i * 3 + 1]! * 0.012, -v[i * 3 + 2]! * 0.012, 5, 2.6 - 1.6 * k, 0.7 * (1 - k), 1 - k, 0.0016);
      });
      const [wx, wy, wz] = air.draught;
      run(dust, dt, -0.05, 1.5, (i, k) => {
        const light = lit(dust, i);
        dust.pos[i * 3]! += wx * dt;
        dust.pos[i * 3 + 1]! += wy * dt;
        dust.pos[i * 3 + 2]! += wz * dt;
        tint.setHex(dust.b[i]!);
        dust.setVisual(i, 0, 0, 0, tint.r * light, tint.g * light * 0.86, tint.b * light * 0.66, 0.16 * Math.min(1, k * 12) * (1 - k) ** 1.5, dust.a[i]! * (1 + 1.6 * k));
      });

      // Smoke gathers under the roof round the player, and comes off every fire.
      smokeOwed += dt * (air.smoke01 * 9 + fires.length * 6);
      for (; smokeOwed >= 1; smokeOwed--) {
        const fire = fires.length && random() < 0.5 ? fires[Math.floor(random() * fires.length)]! : null;
        const [x, y, z] = fire ? fire.at : [eye.x + around() * 5, eye.y + 0.15 + random() * 0.25, eye.z + around() * 5];
        const i = smoke.spawn(x, fire ? y + 0.4 : y, z, around() * 0.12, fire ? 0.7 : 0.02, around() * 0.12, fire ? 3 : 5);
        if (i >= 0) smoke.a[i] = fire ? 0.12 : 0.35 + 0.35 * random();
      }
      run(smoke, dt, 0, 0.35, (i, k) => {
        const light = lit(smoke, i);
        smoke.pos[i * 3]! += wx * dt;
        smoke.pos[i * 3 + 2]! += wz * dt;
        smoke.setVisual(i, 0, 0, 0, 0.05 + light * 0.5, 0.045 + light * 0.44, 0.04 + light * 0.36, 0.2 * Math.sin(k * Math.PI), smoke.a[i]! * (1 + 1.8 * k));
      });
      for (const { at, heat01 } of fires) {
        flameOwed += dt * heat01 * 60;
        for (; flameOwed >= 1; flameOwed--) {
          // Tongues come out between the logs and on top, taller in the middle.
          const [dx, dz] = [around() * 0.62, around() * 0.62], middle = 1 - Math.hypot(dx, dz);
          const i = flames.spawn(at[0] + dx, at[1] + 0.12 + 0.3 * middle * random(), at[2] + dz, -dx * 0.5, 0.5 + 0.7 * random(), -dz * 0.5, 0.4 + 0.4 * random());
          if (i < 0) break;
          flames.a[i] = (0.25 + 0.4 * random()) * (0.4 + 0.6 * heat01) * middle;
          if (random() < 0.08) sparks.spawn(at[0] + dx, at[1] + 0.4, at[2] + dz, around() * 0.6, 1.4 + random(), around() * 0.6, 0.5 + 0.5 * random());
        }
      }
      if (fires.length === 0) flameOwed = 0;
      run(flames, dt, 0.6, 0, (i, k) => {
        const tall = flames.a[i]! * (0.4 + 0.6 * Math.sin(k * Math.PI));
        flames.setVisual(i, 0.05 * Math.sin(timeS * 7 + i), -tall, 0.05 * Math.cos(timeS * 6 + i), 3.2, 1.25 - 0.4 * k, 0.26, 0.8 * Math.min(1, k * 6) * (1 - k), 0.075 + 0.07 * tall);
      });
    },
  };
}
