/**
 * The steeling box (docs/04 §6): bars in charcoal dust, sealed with clay and left overnight. Carbon goes in from the
 * surface, so a thin bar takes up more, and only iron hot enough to be austenite takes it at all.
 *
 * Shortened: days of soaking pass in a night. Simplified: the carbon is even through the bar.
 */
import { AMBIENT_K, clamp01, ramp, TICK_H, type Box } from './types';

export const BOX = {
  maxBars: 4,
  seams: 4,
  /** A full charge, and the hours it burns. */
  coalKg: 8,
  burnsH: 9,
  /** What the iron would come to if left for ever (%). */
  fullPct: 1.3,
  /** Iron that has been hotter than this goes soft as it cools in the box (K). */
  softensK: 900,
} as const;

export const newBox = (): Box => ({ bars: [], coalKg: 0, seams: 0, lit: false, tempK: AMBIENT_K, hottestK: AMBIENT_K, chimneyM: 0 });
export const boxHasBurnt = ({ hottestK }: Box): boolean => hottestK > AMBIENT_K;

/** The chimney's own pull keeps the coals this hot with nobody at the bellows (K). */
export const boxHeatK = (chimneyM: number): number => 950 + 250 * Math.min(1.2, Math.max(0, (chimneyM - 0.9) / 2.1));

export function tickBox(box: Box): void {
  const burning = box.lit && box.coalKg > 0;
  box.tempK += ((burning ? boxHeatK(box.chimneyM) : AMBIENT_K) - box.tempK) * (1 - Math.exp(-TICK_H / (burning ? 0.3 : 1)));
  if (burning) box.hottestK = Math.max(box.hottestK, box.tempK);
  if (!burning) {
    if (box.tempK < 400) box.lit = false;
    return;
  }
  box.coalKg = Math.max(0, box.coalKg - (BOX.coalKg / BOX.burnsH) * TICK_H);
  const leak = 1 - box.seams / BOX.seams;
  for (const bar of box.bars) {
    // Below about 1000 K iron holds next to no carbon.
    const pace = (0.44 / BOX.burnsH) * Math.pow(0.012 / bar.thicknessM, 1.25) * ramp(box.tempK, 1000, 1200)
      * (1 - Math.min(0.6, 2 * bar.p)) * (1 - leak);
    bar.c += Math.max(0, BOX.fullPct - bar.c) * (1 - Math.exp(-pace * TICK_H));
    bar.burn01 = clamp01(bar.burn01 + ((leak * ramp(box.tempK, 1000, 1200)) / BOX.burnsH) * TICK_H);
  }
}
