/**
 * Strike v2 phase C (docs/17 §4.2): how much a blow cracks the steel. Pure, beside `flow.ts`, and shared by the
 * strike (strike.ts) and the set-down's hinges (bend.ts through strike.ts).
 *
 * Crack damage is a normalised Cockcroft–Latham sum, one number per station: each blow adds its strain times the
 * share of it that is tension at a free surface, over the strain the steel takes in full tension before it fails,
 *   ΔD = e · τ / ε_f.
 * The forge computes each blow's increment because it has the geometry; the worker keeps the total (`crack`) and
 * anneals what is still incubation (sim/damage.ts). At 1 the station fractures (`PART.fractureAt`).
 *
 * - Ductility falls below the steel's working floor (`forgeFloorK`, the same floor the label, the cold-blow flag and
 *   the advice read), dips again in the blue range, and is eaten by work hardening, burning, coarse grain and
 *   martensite. High-carbon steel has less at every heat.
 * - Tension is small in well-supported compression. A thin section spread wide cracks at its free edges; a neck
 *   thinned against fatter neighbours is pulled apart along the bar; a set-down's hinge bends its outer fibre open.
 */
import { forgeFloorK } from '../contracts/constants';
import { FRACTURE } from './tuning';

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

/** Ductility of steel of `carbonPct` above its working floor (strain to failure in full tension). */
export const hotDuctility = (carbonPct: number): number => FRACTURE.hotBase - FRACTURE.hotPerPct * Math.max(carbonPct, 0);

/** Ductility of steel of `carbonPct` well below its working floor, outside the blue range. */
export const coldDuctility = (carbonPct: number): number =>
  Math.max(FRACTURE.coldMin, FRACTURE.coldBase - FRACTURE.coldPerPct * Math.max(carbonPct, 0));

/** Blue brittleness: `FRACTURE.blueFactor` between `blueFromK` and `blueToK`, else 1. */
export const blueFactor = (tempK: number): number =>
  tempK >= FRACTURE.blueFromK && tempK <= FRACTURE.blueToK ? FRACTURE.blueFactor : 1;

/**
 * The strain to failure under full tension of steel of `carbonPct` at `tempK` (docs/17 §4.2). `workHardening`,
 * `burn` and `martensite` are 0..1; `grain` is the prior austenite grain index, 1 as supplied. Never below
 * `FRACTURE.minDuctility`. Non-finite state counts as sound steel.
 */
export function ductility(
  tempK: number,
  carbonPct: number,
  workHardening = 0,
  burn = 0,
  grain = 1,
  martensite = 0,
): number {
  const hot = hotDuctility(carbonPct), cold = coldDuctility(carbonPct);
  const floor = forgeFloorK(carbonPct);
  const w = clamp01((tempK - (floor - FRACTURE.rampK)) / FRACTURE.rampK);
  const base = cold * blueFactor(tempK) + (hot - cold) * w * w;
  const wh = Number.isFinite(workHardening) ? clamp01(workHardening) : 0;
  const b = Number.isFinite(burn) ? clamp01(burn) : 0;
  const g = Number.isFinite(grain) ? Math.max(grain, 1) : 1;
  const m = Number.isFinite(martensite) ? clamp01(martensite) : 0;
  const left = (1 - FRACTURE.hardeningLoss * wh) * (1 - b) * (1 - b) / (1 + FRACTURE.grainLoss * (g - 1)) *
    (1 - FRACTURE.martensiteLoss * m);
  return Math.max(FRACTURE.minDuctility, base * left);
}

/** The part of that tension which pulls the sides open, across the bar: thin metal spreading at a free edge. */
export function edgeTension(elongation: number, widthM: number, thicknessM: number): number {
  const aspect = thicknessM > 0 ? widthM / thicknessM : 0;
  return (1 - clamp01(elongation)) * clamp01((aspect - FRACTURE.aspectFrom) / FRACTURE.aspectSpan);
}

/**
 * The tension factor τ of a blow on one station (docs/17 §4.2): the share of its compressive strain that appears as
 * tension at a free surface.
 * - `elongation`: the share `a` of the strain that went into length (the rest spread the section);
 * - `widthM` / `thicknessM`: the section across and along the blow, as the blow met it;
 * - `areaM2` and `neighbourAreaM2`: the station's section and the fatter of its neighbours' (0 or less: none).
 */
export function tension(
  elongation: number,
  widthM: number,
  thicknessM: number,
  areaM2: number,
  neighbourAreaM2: number,
): number {
  const neck = neighbourAreaM2 > 0 ? clamp01(elongation) * clamp01(1 - areaM2 / neighbourAreaM2) : 0;
  return FRACTURE.tau0 + edgeTension(elongation, widthM, thicknessM) + neck;
}

/** One blow's crack damage on a station: strain `e` at tension `tau` on steel of ductility `ductilityLeft`. */
export const damageOf = (e: number, tau: number, ductilityLeft: number): number =>
  e > 0 && tau > 0 ? (e * tau) / Math.max(ductilityLeft, FRACTURE.minDuctility) : 0;

/**
 * The crack damage a set-down hinge turning `angleRad` does to its station: its outer fibre's tensile strain,
 * `FRACTURE.bendShare` × the angle, in full tension.
 */
export const bendDamage = (angleRad: number, ductilityLeft: number): number =>
  damageOf(FRACTURE.bendShare * Math.abs(angleRad), 1, ductilityLeft);
