/** The coal bed: lit or cold, and how hot the bellows drive it. */
import { TEMP_K } from '../contracts/constants';
import { HEARTH } from './tuning';

export interface HearthState {
  lit: boolean;
  fire01: number;
  bedK: number;
  flow01: number;
}

export function createHearth(): HearthState {
  return { lit: false, fire01: 0, bedK: TEMP_K.ambient, flow01: 0 };
}

export function setAirflow(h: HearthState, flow01: number): void {
  h.flow01 = Number.isFinite(flow01) ? Math.min(HEARTH.maxFlow, Math.max(0, flow01)) : 0;
}

/** Bed temperature an established fire settles at for a given bellows delivery. */
export function bedTargetK(flow01: number): number {
  const span = HEARTH.peakK - HEARTH.embersK;
  if (flow01 <= HEARTH.peakFlow) return HEARTH.embersK + span * Math.pow(flow01 / HEARTH.peakFlow, HEARTH.flowExponent);
  // Cold blast: more air than the coals can burn chills the bed.
  return Math.max(HEARTH.coldBlastFloorK, HEARTH.peakK - HEARTH.coldBlastKPerFlow * (flow01 - HEARTH.peakFlow));
}

export function stepHearth(h: HearthState, dt: number): void {
  if (h.lit) h.fire01 = Math.min(1, h.fire01 + dt / HEARTH.fireGrowS);
  const target = TEMP_K.ambient + h.fire01 * (bedTargetK(h.flow01) - TEMP_K.ambient);
  // Left alone the bed keeps its heat. A cold blast drives through it and chills it as fast as a good one heats it.
  const tau = target > h.bedK || h.flow01 > HEARTH.peakFlow ? HEARTH.riseTauS : HEARTH.fallTauS;
  h.bedK = target + (h.bedK - target) * Math.exp(-dt / tau);
}

/** Bar ↔ bed convective/contact coefficient (W/m²K), before the transfer gain. */
export function bedContactH(h: HearthState): number {
  return HEARTH.hBedBase + HEARTH.hBedPerFlow * Math.min(h.flow01, HEARTH.peakFlow);
}
