/**
 * How hard the steel resists: flow stress, shared by the compression (strike.ts) and the set-down bend (bend.ts).
 *
 * Strike v2 phase A (docs/17 §3): the temperature curve keeps its shape; carbon steepens it instead of stiffening the
 * steel at every heat (its gain fades in hot austenite, and its decay is steeper), and the stress rises with the
 * strain rate, more so the hotter the steel. The rate is optional: without it the rate factor is exactly 1.
 */
import type { BilletMaterialState } from '../contracts/billet';
import { STOCK, STRIKE_ENERGY_J } from '../contracts/constants';
import { FLOW, STRIKE } from './tuning';

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

/** How much of the carbon gain is left at `tempK`: 1 in cool steel, `FLOW.carbonFadeHot` in hot austenite. */
export function carbonFade(tempK: number): number {
  const t = clamp01((tempK - FLOW.carbonFadeFromK) / (FLOW.carbonFadeToK - FLOW.carbonFadeFromK));
  return 1 - (1 - FLOW.carbonFadeHot) * t;
}

/** Strain-rate sensitivity m at `tempK`. */
export function rateSensitivity(tempK: number): number {
  const t = clamp01((tempK - FLOW.rateColdK) / (FLOW.rateHotK - FLOW.rateColdK));
  return FLOW.rateMCold + (FLOW.rateMHot - FLOW.rateMCold) * t;
}

/**
 * The strain rate (1/s) of a blow of `energyJ` on a section `thicknessM` thick along the blow: the hammer's speed
 * at impact over the thickness, ε̇ = v / h with v = √(2E / m).
 */
export function strikeStrainRate(energyJ: number, thicknessM: number): number {
  return Math.sqrt((2 * Math.max(energyJ, 0)) / STRIKE.hammerMassKg) / Math.max(thicknessM, 1e-6);
}

/** The reference rate: a heavy blow on stock. At it the rate factor is 1, so today's numbers stay the baseline. */
export const REF_STRAIN_RATE = strikeStrainRate(STRIKE_ENERGY_J.heavy, STOCK.thicknessM);

/**
 * Flow stress (Pa) at temperature `tempK`, docs/07 §3.2 and docs/17 §3. `strainRate` (1/s) is optional: absent,
 * the stress is that of the reference rate (`REF_STRAIN_RATE`) exactly.
 */
export function flowStressPa(tempK: number, workHardening: number, carbonPct: number, strainRate?: number): number {
  const t01 = Math.min(Math.max((tempK - FLOW.refK) / FLOW.spanK, 0), FLOW.maxT01);
  const wh = clamp01(workHardening);
  const carbon = Math.max(carbonPct, 0);
  const steepening = 1 + FLOW.carbonSteepening * Math.max(0, carbon - FLOW.carbonRefPct);
  const sigma =
    FLOW.sigma0Pa *
    (1 + FLOW.carbonGainPerPct * carbon * carbonFade(tempK)) *
    (1 + FLOW.hardeningGain * wh) *
    Math.exp(-FLOW.decay * steepening * t01);
  if (strainRate === undefined) return sigma;
  const ratio = Math.min(Math.max(strainRate / REF_STRAIN_RATE, FLOW.rateRatioMin), FLOW.rateRatioMax);
  // A rate that is not a number is no rate at all: the reference.
  return Number.isFinite(ratio) ? sigma * Math.pow(ratio, rateSensitivity(tempK)) : sigma;
}

/**
 * Flow stress of station `i` as a blow meets it: the surface and the core, weighted. `strainRate` as in
 * `flowStressPa`.
 */
export function stationFlowPa(state: BilletMaterialState, i: number, carbonPct: number, strainRate?: number): number {
  const tEff = (1 - FLOW.coreWeight) * state.surfaceK[i]! + FLOW.coreWeight * state.coreK[i]!;
  return flowStressPa(tEff, state.workHardening[i]!, carbonPct, strainRate);
}
