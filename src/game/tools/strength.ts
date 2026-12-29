/**
 * How strong iron is, from what was done to it. The edge at the rock, the struck wedge, the hung hinge and the bent
 * spring all read these few laws, so a piece behaves the same in the mine and in a trial (docs/04 §7, docs/06 §3.1).
 */
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The iron at one place in a piece. */
export interface Metal {
  /** Vickers hardness, with what phosphorus adds. */
  hv: number;
  /** Prior austenite grain, 1 as supplied. */
  grain: number;
  crack: number;
  burn: number;
  /** Mass percent. */
  p: number;
  slag: number;
}

/** Phosphorus stiffens plain iron by about 40 HV for each 0.1 % (docs/04 §7). */
export const PHOSPHORUS_HV = 400;
const YOUNGS_PA = 205e9;
/** Iron yields at about a third of its Vickers hardness; a little less for soft iron that has not been worked. */
const YIELD_PA_PER_HV = 2.6e6;

export const yieldPa = (hv: number): number => YIELD_PA_PER_HV * hv;
export const yieldStrain = (hv: number): number => yieldPa(hv) / YOUNGS_PA;

/** What phosphorus leaves of the toughness of cold iron: 0.97 at 0.04 %, three quarters at 0.12 %, a third at 0.30 %. */
export const coldShort = (p: number): number => 1 / (1 + (Math.max(0, p) / 0.225) ** 2);

/** What slag leaves of the strength across the grain: none at 8 %. */
export const slagBond = (slag: number): number => clamp01(1 - Math.max(0, slag) / 8);

/** Toughness left by hardness (HV): steel keeps most of it to a straw temper, and loses the rest quickly above that. */
const BY_HARDNESS = [[200, 1], [600, 0.6], [820, 0.08]] as const;
function byHardness(hv: number): number {
  let [h0, t0]: readonly [number, number] = BY_HARDNESS[0];
  if (hv <= h0) return t0;
  for (const [h1, t1] of BY_HARDNESS) {
    if (hv <= h1) return t0 + ((t1 - t0) * (hv - h0)) / (h1 - h0);
    [h0, t0] = [h1, t1];
  }
  return t0;
}

/** Iron as tough as this gives, and does not break. */
const GIVES01 = 0.8;
const RISES_FROM01 = 0.7;
/**
 * How much it takes to break iron of this toughness, as a share of what breaks the toughest that breaks at all. From a
 * little below the iron that only gives it rises steeply, so that no hair of phosphorus or of hardness turns rope into glass.
 */
export const breaking = (tough01: number): number =>
  tough01 >= GIVES01 ? Infinity : tough01 * Math.max(1, (GIVES01 - RISES_FROM01) / (GIVES01 - tough01));

/** How much of a hard blow the iron takes, 0 glass to 1 soft clean iron, at the cold of a mine or a morning. */
export function toughness01({ hv, grain, crack, burn, p }: Metal): number {
  const sound = (1 - clamp01(crack)) ** 2 * (1 - clamp01(burn)) ** 2;
  return clamp01((byHardness(hv) * coldShort(p) * sound) / (1 + 0.3 * Math.max(0, grain - 1)));
}
