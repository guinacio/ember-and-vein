/** The end of a Journey (docs/06 §1): a blade of steel the player made, from ore they dug, over the hearth. */
import type { Composition, Origin } from '../../contracts/item';
import { BLADES, edged01 } from '../tools/edge';
import { turned, type PieceReading } from '../tools/reading';

/** Hard enough to hold an edge (HV), about 40 HRC. */
const HARD_HV = 392;
/** Bent so far, it does not lie along the pegs (rad). */
const BENT_RAD = 0.35;
/** This much of its length cuts: a hand's breadth or so, two places on the wheel. A knife as thick as its guide takes a minute and a half at each. */
const EDGED_01 = 0.1;

/** Why this is not the blade the pegs are for, in words; null when it is. */
export function notTheBlade(name: string | undefined, origin: Readonly<Origin> | undefined, { c }: Readonly<Composition>, reading: PieceReading): string | null {
  if (!BLADES.includes(name ?? '')) return 'It hangs there. The pegs are set for a blade.';
  if (origin?.smelt === undefined) return 'It hangs well. The iron in it was dug by somebody else.';
  if (c < 0.3) return 'It hangs well. It is plain iron, and will not hold an edge.';
  if (turned(reading) > BENT_RAD) return 'It hangs crooked. It must be straightened on the anvil.';
  if (reading.stations.some((one) => one.crack >= 0.3)) return 'It hangs there. There is a crack in it.';
  if (Math.max(...reading.stations.map((one) => one.hv)) < HARD_HV) return 'It hangs well. It has not been hardened.';
  if (edged01(reading) < EDGED_01) return 'It hangs well. It has no edge yet: lean it on the wheel, one face and then the other.';
  return null;
}
