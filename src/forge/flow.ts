/** How hard the steel resists: flow stress, shared by the compression (strike.ts) and the set-down bend (bend.ts). */
import type { BilletMaterialState } from '../contracts/billet';
import { FLOW } from './tuning';

/** Flow stress (Pa) at temperature `tempK`, docs/07 §3.2. */
export function flowStressPa(tempK: number, workHardening: number, carbonPct: number): number {
  const t01 = Math.min(Math.max((tempK - FLOW.refK) / FLOW.spanK, 0), FLOW.maxT01);
  const wh = Math.min(Math.max(workHardening, 0), 1);
  return (
    FLOW.sigma0Pa *
    (1 + FLOW.carbonGainPerPct * Math.max(carbonPct, 0)) *
    (1 + FLOW.hardeningGain * wh) *
    Math.exp(-FLOW.decay * t01)
  );
}

/** Flow stress of station `i` as a blow meets it: the surface and the core, weighted. */
export function stationFlowPa(state: BilletMaterialState, i: number, carbonPct: number): number {
  const tEff = (1 - FLOW.coreWeight) * state.surfaceK[i]! + FLOW.coreWeight * state.coreK[i]!;
  return flowStressPa(tEff, state.workHardening[i]!, carbonPct);
}
