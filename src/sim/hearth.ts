/** The coal bed: lit or cold, and how hot the bellows drive it. */
import { FINISHED_HEARTH, type HearthCurve } from '../contracts/building';
import { TEMP_K } from '../contracts/constants';
import { HEARTH } from './tuning';

export interface HearthState {
  lit: boolean;
  fire01: number;
  bedK: number;
  flow01: number;
  /** What the masonry makes of the air (docs/05 §3). Free forge's is `FINISHED_HEARTH`, `HEARTH`'s own numbers. */
  curve: Readonly<HearthCurve>;
}

/** A curve that burns: finite, and no cooler blown than left alone. Null for one that makes no sense. */
export function usableCurve(curve: Readonly<HearthCurve>): HearthCurve | null {
  const { embersK, peakK, rawAir } = curve;
  return [embersK, peakK, rawAir].every(Number.isFinite) && embersK >= TEMP_K.ambient && peakK >= embersK && rawAir >= 0
    ? { embersK, peakK, rawAir } : null;
}

export function createHearth(): HearthState {
  return { lit: false, fire01: 0, bedK: TEMP_K.ambient, flow01: 0, curve: FINISHED_HEARTH };
}

export function setAirflow(h: HearthState, flow01: number): void {
  h.flow01 = Number.isFinite(flow01) ? Math.min(HEARTH.maxFlow, Math.max(0, flow01)) : 0;
}

/** Bed temperature an established fire settles at for a given bellows delivery. */
export function bedTargetK(flow01: number, { embersK, peakK }: Readonly<HearthCurve> = FINISHED_HEARTH): number {
  const span = peakK - embersK;
  if (flow01 <= HEARTH.peakFlow) return embersK + span * Math.pow(flow01 / HEARTH.peakFlow, HEARTH.flowExponent);
  // Cold blast: more air than the coals can burn chills the bed.
  return Math.max(HEARTH.coldBlastFloorK, peakK - HEARTH.coldBlastKPerFlow * (flow01 - HEARTH.peakFlow));
}

export function stepHearth(h: HearthState, dt: number): void {
  if (h.lit) h.fire01 = Math.min(1, h.fire01 + dt / HEARTH.fireGrowS);
  const target = TEMP_K.ambient + h.fire01 * (bedTargetK(h.flow01, h.curve) - TEMP_K.ambient);
  // Left alone the bed keeps its heat. A cold blast drives through it and chills it as fast as a good one heats it.
  const tau = target > h.bedK || h.flow01 > HEARTH.peakFlow ? HEARTH.riseTauS : HEARTH.fallTauS;
  h.bedK = target + (h.bedK - target) * Math.exp(-dt / tau);
}

/** Bar ↔ bed convective/contact coefficient (W/m²K), before the transfer gain. */
export function bedContactH(h: HearthState): number {
  return HEARTH.hBedBase + HEARTH.hBedPerFlow * Math.min(h.flow01, HEARTH.peakFlow);
}
