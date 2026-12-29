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

/** What phosphorus leaves of the toughness of cold iron: 0.95 at 0.04 %, two thirds at 0.12 %, a quarter at 0.30 %. */
export const coldShort = (p: number): number => 1 / (1 + (Math.max(0, p) / 0.17) ** 2);

/** What slag leaves of the strength across the grain: none at 8 %. */
export const slagBond = (slag: number): number => clamp01(1 - Math.max(0, slag) / 8);

/**
 * How much of a hard blow the iron takes, 0 glass to 1 soft clean iron, at the cold of a mine or a morning. Hardness
 * costs toughness: a tempered drill keeps about half, a quenched and untempered one a tenth.
 */
export function toughness01({ hv, grain, crack, burn, p }: Metal): number {
  const hard = 1 - 0.93 * clamp01((hv - 200) / 600);
  const sound = (1 - clamp01(crack)) ** 2 * (1 - clamp01(burn)) ** 2;
  return clamp01((hard * coldShort(p) * sound) / (1 + 0.3 * Math.max(0, grain - 1)));
}
