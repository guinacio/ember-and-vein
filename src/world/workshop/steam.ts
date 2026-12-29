/** Steam out of joints laid today, once the fire under them grows hot: puffs before the edges of the stones, which rise and thin out. */
import { ParticlePool } from '../../render';
import { range, type Rng } from '../rng';
import type { Corner } from './parts';

const PER_SECOND = 45;
/** The hearth stands with its back to the wall: what comes out behind is not seen. */
const TO_THE_ROOM = 0.3, TRIES = 8;

/** `on`: a corner of a part that is wet, taken by a number from 0 to 1. */
export function createJointSteam(on: (label: string, at01: number) => Corner | null, rng: Rng) {
  const pool = new ParticlePool(90, 'puff', 'workshop:steam');
  let owed = 0;
  pool.commit();
  const puff = (label: string) => {
    for (let i = 0; i < TRIES; i++) {
      const corner = on(label, rng());
      if (!corner || corner.out.z < TO_THE_ROOM) continue;
      const { x, y, z } = corner.at.addScaledVector(corner.out, 0.03);
      return pool.spawn(x, y, z, range(rng, -0.05, 0.05), range(rng, 0.25, 0.45), range(rng, 0.06, 0.2), range(rng, 1, 1.8));
    }
  };
  return {
    mesh: pool.mesh,
    /** Every frame, with the parts that steam now. */
    update(dtS: number, labels: readonly string[]): void {
      if (labels.length === 0 && pool.count === 0) return;
      owed = labels.length > 0 ? owed + dtS * PER_SECOND : 0;
      for (; owed >= 1; owed--) puff(labels[Math.floor(rng() * labels.length)]!);
      for (let i = 0; i < pool.count;) {
        const age01 = (pool.age[i]! += dtS) / pool.life[i]!;
        if (age01 >= 1) {
          pool.kill(i);
          continue;
        }
        for (let k = 0; k < 3; k++) pool.pos[i * 3 + k]! += pool.vel[i * 3 + k]! * dtS;
        pool.setVisual(i, 0, -0.03, 0, 0.62, 0.6, 0.57, Math.min(1, age01 * 8) * (1 - age01) ** 1.5 * 0.5, 0.03 + 0.17 * age01);
        i++;
      }
      pool.commit();
    },
  };
}
