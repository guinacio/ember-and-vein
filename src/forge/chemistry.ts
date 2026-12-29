/**
 * What sulphur, phosphorus and slag do to a bar under the hammer (docs/04 §7). Pure, beside `fracture.ts`, whose
 * ductility these divide. Every factor is exactly 1, and every load exactly 0, for iron inside the harmless limits of
 * docs/00 or with no composition at all, so a clean bar is struck as it always was.
 *
 * - **Sulphur** sits between the grains as a film that melts at a red to orange heat. Worked there the iron tears.
 *   Above the band the film is taken up again, and below it, it is solid: both are safe.
 * - **Phosphorus** makes the grains part when cold. What counts is how hard one blow is for the section, not how many
 *   there were, so light blows never add up to a break.
 * - **Slag** lies in strings along the bar. Along them it does no harm; whatever pulls the bar open across them, a bend,
 *   a punch, metal spreading at an edge, runs a crack along it.
 */
import type { PartCause } from '../contracts/billet';
import type { Composition } from '../contracts/item';

export const CHEMISTRY = {
  /** Harmless up to here (mass percent), as docs/00 has it. */
  harmless: { s: 0.03, p: 0.08, slag: 2 },
  /** Ductility falls as 1 / (1 + gain · (excess / span)²). */
  sulphur: { span: 0.02, gain: 3.5 },
  /** Red-short from the second to the third (K), fading to none at the first and the last. */
  redShortK: [1090, 1150, 1350, 1400],
  coldPhosphorus: { span: 0.04, gain: 1.5 },
  slag: { span: 2, gain: 0.6 },
  /** Cold-short up to the first (K), not at all from the second. */
  coldShortK: [330, 390],
  /**
   * A blow's load on cold phosphoric iron, as a share of what breaks it: `atLimit` for a 90 J blow on 24 mm square at the
   * harmless limit, `perPct` more for each percent past it. From `cracksFrom` it cracks, at 1 it breaks.
   */
  impact: { refJ: 90, refAreaM2: 0.024 * 0.024, atLimit: 0.7, perPct: 2.5, cracksFrom: 0.7 },
  /** Vickers hardness phosphorus adds to plain iron, per percent. */
  phosphorusHV: 400,
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const falls = (excess: number, { span, gain }: { span: number; gain: number }): number =>
  excess > 0 ? 1 / (1 + gain * (excess / span) ** 2) : 1;

/** How far steel at `tempK` is in the red-short band, 0..1. */
export function redShort01(tempK: number): number {
  const [from, full, to, end] = CHEMISTRY.redShortK;
  return clamp01(Math.min((tempK - from) / (full - from), (end - tempK) / (end - to)));
}

/** How far steel at `tempK` is cold-short, 0..1. */
export const coldShort01 = (tempK: number): number =>
  clamp01((CHEMISTRY.coldShortK[1] - tempK) / (CHEMISTRY.coldShortK[1] - CHEMISTRY.coldShortK[0]));

/** Ductility left by sulphur at `tempK`, by phosphorus at `tempK`, and by slag when the bar is pulled across its grain. */
export const sulphurFactor = (s: number, tempK: number): number =>
  1 - redShort01(tempK) * (1 - falls(s - CHEMISTRY.harmless.s, CHEMISTRY.sulphur));
export const phosphorusFactor = (p: number, tempK: number): number =>
  1 - coldShort01(tempK) * (1 - falls(p - CHEMISTRY.harmless.p, CHEMISTRY.coldPhosphorus));
export const slagFactor = (slag: number): number => falls(slag - CHEMISTRY.harmless.slag, CHEMISTRY.slag);

/** The factor on a station's ductility. `acrossGrain`: the load pulls the bar open across its length's grain. */
export function chemistryFactor(iron: Readonly<Composition> | undefined, tempK: number, acrossGrain = false): number {
  if (!iron) return 1;
  return sulphurFactor(iron.s, tempK) * phosphorusFactor(iron.p, tempK) * (acrossGrain ? slagFactor(iron.slag) : 1);
}

/**
 * The crack a blow of `energyJ` opens at once in cold phosphoric iron of section `areaM2`: 0 for a blow it takes, 1 for
 * one that breaks it. Not a sum: a hundred light blows are a hundred times nothing.
 */
export function impactCrack(iron: Readonly<Composition> | undefined, tempK: number, energyJ: number, areaM2: number): number {
  const over = (iron?.p ?? 0) - CHEMISTRY.harmless.p;
  if (!(over > 0) || !(areaM2 > 0)) return 0;
  const { refJ, refAreaM2, atLimit, perPct, cracksFrom } = CHEMISTRY.impact;
  const load = coldShort01(tempK) * (energyJ / refJ) * (refAreaM2 / areaM2) * (atLimit + perPct * over);
  return clamp01((load - cracksFrom) / (1 - cracksFrom));
}

/**
 * Why steel in this state fails there: what takes most of its ductility away, or plain fracture. Burning (`burn01`, 0..1)
 * is weighed beside what is in the iron, by the share of the ductility it leaves (`fracture.ts`).
 */
export function causeOf(iron: Readonly<Composition> | undefined, tempK: number, acrossGrain: boolean, burn01 = 0): PartCause {
  if (!iron) return 'fracture';
  const left: [PartCause, number][] = [
    ['hotShort', sulphurFactor(iron.s, tempK)], ['coldShort', phosphorusFactor(iron.p, tempK)],
    ['slag', acrossGrain ? slagFactor(iron.slag) : 1], ['burnt', (1 - clamp01(burn01)) ** 2],
  ];
  const [cause, factor] = left.reduce((worst, one) => (one[1] < worst[1] ? one : worst));
  return factor < 0.7 ? cause : 'fracture';
}

/** What phosphorus adds to the hardness of a piece's soft iron (HV), for the worker's `restore`. Empty for clean iron. */
export const ironHardness = (iron: Readonly<Composition> | undefined): { phosphorusHV?: number } =>
  iron && iron.p > 0 ? { phosphorusHV: iron.p * CHEMISTRY.phosphorusHV } : {};
