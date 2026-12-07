/** Scale, burning, work hardening and cold-work cracks. */
import { burnPointK, TEMP_K } from '../contracts/constants';
import type { Medium } from '../contracts/sim';
import type { BarState } from './bar';
import { clamp01 } from './steel';
import { addStationHeat } from './thermal';
import { BURN, SCALE, WORK } from './tuning';

/** Time-driven damage: scale growth, burn, and recrystallisation of work hardening. */
export function stepDamage(bar: BarState, medium: Medium, coverage: Float64Array, flow01: number, dt: number): void {
  const burnK = burnPointK(bar.carbonPct);
  const hearthFactor = SCALE.hearthBase + SCALE.hearthPerFlow * flow01;
  for (let i = 0; i < bar.n; i++) {
    const ts = bar.surfaceK[i]!;

    // Scale grows in air and in the coals, not under water or where the anvil face covers it.
    const t = (ts - SCALE.startK) / (SCALE.fullRateK - SCALE.startK);
    if (t > 0) {
      const w = coverage[i]!;
      const exposure =
        medium === 'hearth' ? 1 - w + w * hearthFactor : medium === 'water' ? 1 - w : 1;
      const rate = SCALE.ratePerS * Math.min(t, 1.5) ** 2 * exposure;
      bar.scale01[i] = clamp01(bar.scale01[i]! + rate * (1 - bar.scale01[i]!) * dt);
    }

    if (ts > burnK) bar.burn[i] = clamp01(bar.burn[i]! + BURN.perKelvinPerS * (ts - burnK) * dt);

    const mean = 0.5 * (ts + bar.coreK[i]!);
    if (mean > WORK.recrystallizeK && bar.workHardening[i]! > 0) {
      bar.workHardening[i] = bar.workHardening[i]! * Math.exp(-dt / WORK.recoveryTauS);
    }
  }
}

export function anyBurning(bar: BarState): boolean {
  const burnK = burnPointK(bar.carbonPct);
  for (let i = 0; i < bar.n; i++) if (bar.surfaceK[i]! > burnK || bar.coreK[i]! > burnK) return true;
  return false;
}

/** Applies a blow's consequences, after the geometry has been updated. */
export function applyStrikeDamage(bar: BarState, strain: Float32Array, energyJ: number): void {
  const n = Math.min(bar.n, strain.length);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const e = strain[i]!;
    if (e > 0 && Number.isFinite(e)) total += e;
  }
  if (!(total > 0)) return;
  const heat = Number.isFinite(energyJ) && energyJ > 0 ? WORK.plasticEta * energyJ : 0;

  for (let i = 0; i < n; i++) {
    const e = strain[i]!;
    if (!(e > 0) || !Number.isFinite(e)) continue;
    const tK = bar.surfaceK[i]!; // the state the blow met

    bar.scale01[i] = bar.scale01[i]! * (1 - Math.min(SCALE.flakeMax, SCALE.flakeBase + SCALE.flakePerStrain * e));

    if (tK < TEMP_K.plasticFloor) {
      const coldness = clamp01((TEMP_K.plasticFloor - tK) / (TEMP_K.plasticFloor - WORK.coldK));
      const wh = clamp01(bar.workHardening[i]! + e * WORK.hardeningPerStrain * (1 + WORK.coldBoost * coldness));
      bar.workHardening[i] = wh;
      const hardened = Math.max(0, wh - WORK.crackHardeningThreshold) / (1 - WORK.crackHardeningThreshold);
      const veryCold = tK < TEMP_K.faintRed ? 1 : 0;
      bar.crack[i] = clamp01(bar.crack[i]! + e * WORK.crackPerStrain * (hardened + veryCold));
    } else {
      const hotness = clamp01((tK - TEMP_K.plasticFloor) / WORK.reliefRampK);
      bar.workHardening[i] = bar.workHardening[i]! * Math.exp(-WORK.reliefPerStrain * e * hotness);
    }

    addStationHeat(bar, i, (heat * e) / total);
  }
}
