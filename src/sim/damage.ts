/**
 * Scale, burning, work hardening and cracks.
 *
 * Strike v2 phase C (docs/17 §4.2, §8): the forge computes each blow's crack damage, because it has the geometry, and
 * sends it with the strike (`crackDelta`); the worker keeps the total. Damage under `WORK.crackSeen` is incubation and
 * anneals out above the recrystallisation heat with work hardening's time constant; from there up it is a crack and
 * never falls. A strike without `crackDelta` keeps the old cold-crack law.
 */
import { burnPointK, TEMP_K } from '../contracts/constants';
import type { Medium } from '../contracts/sim';
import type { BarState } from './bar';
import { clamp01 } from './steel';
import { addStationHeat } from './thermal';
import { BURN, SCALE, WORK } from './tuning';

/** Time-driven damage: scale growth, burn, and recrystallisation of work hardening. */
export function stepDamage(bar: BarState, medium: Medium, coverage: Float64Array, flow01: number, dt: number, rawAir = 1): void {
  const burnK = burnPointK(bar.carbonPct);
  // A shallow pot lets raw air through to the steel: it scales faster there.
  const hearthFactor = (SCALE.hearthBase + SCALE.hearthPerFlow * flow01) * rawAir;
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
    if (mean > WORK.recrystallizeK) {
      const relax = Math.exp(-dt / WORK.recoveryTauS);
      if (bar.workHardening[i]! > 0) bar.workHardening[i] = bar.workHardening[i]! * relax;
      // Incubation anneals out with the hardening; a crack that shows stays.
      const crack = bar.crack[i]!;
      if (crack > 0 && crack < WORK.crackSeen) bar.crack[i] = crack * relax;
    }
  }
}

export function anyBurning(bar: BarState): boolean {
  const burnK = burnPointK(bar.carbonPct);
  for (let i = 0; i < bar.n; i++) if (bar.surfaceK[i]! > burnK || bar.coreK[i]! > burnK) return true;
  return false;
}

/**
 * Applies a blow's consequences, after the geometry has been updated. `crackDelta` (the forge's damage per station)
 * is added to `crack`, clamped to 1, in place of the old cold-crack law; one of the wrong length is ignored, and so
 * are non-finite or negative entries.
 */
export function applyStrikeDamage(bar: BarState, strain: Float32Array, energyJ: number, crackDelta?: Float32Array): void {
  const forged = crackDelta !== undefined;
  if (forged && crackDelta.length === bar.n) {
    for (let i = 0; i < bar.n; i++) {
      const d = crackDelta[i]!;
      if (d > 0 && Number.isFinite(d)) bar.crack[i] = clamp01(bar.crack[i]! + d);
    }
  }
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
      if (!forged) {
        const hardened = Math.max(0, wh - WORK.crackHardeningThreshold) / (1 - WORK.crackHardeningThreshold);
        const veryCold = tK < TEMP_K.faintRed ? 1 : 0;
        bar.crack[i] = clamp01(bar.crack[i]! + e * WORK.crackPerStrain * (hardened + veryCold));
      }
    } else {
      const hotness = clamp01((tK - TEMP_K.plasticFloor) / WORK.reliefRampK);
      bar.workHardening[i] = bar.workHardening[i]! * Math.exp(-WORK.reliefPerStrain * e * hotness);
    }

    addStationHeat(bar, i, (heat * e) / total);
  }
}
