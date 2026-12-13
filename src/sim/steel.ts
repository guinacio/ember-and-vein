/** Temperature-dependent properties of carbon steel. */
import { STEEL } from './tuning';

export function specificHeat(tK: number): number {
  const cp = STEEL.cpBase + STEEL.cpSlope * (tK - 293);
  return cp < STEEL.cpBase ? STEEL.cpBase : cp > STEEL.cpMax ? STEEL.cpMax : cp;
}

export function conductivity(tK: number, carbonPct: number): number {
  const k = STEEL.kBase - STEEL.kSlope * (tK - 300) - STEEL.kCarbon * carbonPct;
  return k < STEEL.kMin ? STEEL.kMin : k > STEEL.kMax ? STEEL.kMax : k;
}

export function emissivity(scale01: number): number {
  return STEEL.emissivityBare + (STEEL.emissivityScaled - STEEL.emissivityBare) * scale01;
}

/**
 * Hardness of annealed (ferrite plus pearlite) steel on the extended Rockwell C scale: about 7 at 0.2 % C and
 * 15 at 0.8 % C, both far below the ~45 HRC where a file stops biting. A stand-in until M5 models the phases.
 */
export function annealedHardnessHRC(carbonPct: number): number {
  return 5 + 12 * Math.min(1.2, Math.max(0, carbonPct));
}

export function clampK(tK: number): number {
  if (!(tK >= STEEL.minK)) return STEEL.minK; // also catches NaN
  return tK > STEEL.maxK ? STEEL.maxK : tK;
}

export function clamp01(x: number): number {
  if (!(x > 0)) return 0; // also catches NaN
  return x > 1 ? 1 : x;
}
