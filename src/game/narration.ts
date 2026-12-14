/** What the smithy says about the piece whatever station has the smith's hands. Pure rules. */
import { TEMP_K } from '../contracts/constants';
import type { StationEffect } from '../contracts/station';
import type { PieceLocation, PieceStatus } from '../contracts/workpiece';

export interface HeatFacts {
  /** Some station is above its burn point. */
  burning: boolean;
  maxSurfaceK: number;
  /**
   * Replay fix B1: the coarsest prior-austenite grain among the stations still hot enough to coarsen it further
   * (1 as supplied, up to 4.5). Omitted means none is.
   */
  growingGrain?: number;
  /** Replay fix B1: the hottest surface minus the steel's burn point (K), negative below it. Omitted means far below. */
  marginK?: number;
}

/** B1: past this grain the steel is too hot to forge well. */
export const COARSE_GRAIN = 2;
/** B1: within this of the burn point (K) a few bright sparks warn before the steel burns. */
export const NEAR_BURN_K = 30;

export const BURNING_REMARK = 'White sparks leap from the coals — the iron is burning!';
export const NEAR_BURN_REMARK = 'A few bright sparks fly — pull it out.';
export const COARSE_GRAIN_REMARK = 'Too hot to forge well — the grain is coarsening.';
/** U1: the quench finishes a worked piece as bare metal; the grip is the smith's choice. */
export const QUENCH_FINISHED_REMARK = 'Finished. Press I to inspect the piece in hand. H adds a grip at the anvil.';

/** Where the piece is quenched: the tub, or (M5) the oil pot. */
const QUENCHED_IN: readonly PieceLocation[] = ['tub', 'oil'];

/**
 * The heat warnings, from the most urgent: burning, then a few sparks just short of the burn point, then grain
 * coarsening (B1). At most one a frame, each keyed so it repeats only on its interval. And a worked piece quenched
 * cold counts as finished, as bare metal (U1).
 */
export function narrate(heat: HeatFacts, location: PieceLocation, status: Readonly<PieceStatus>): StationEffect[] {
  const effects: StationEffect[] = [];
  if (heat.burning) {
    effects.push({ type: 'remark', key: 'burning', everyS: 12, text: BURNING_REMARK });
  } else if ((heat.marginK ?? -Infinity) > -NEAR_BURN_K) {
    effects.push({ type: 'remark', key: 'nearBurn', everyS: 10, text: NEAR_BURN_REMARK });
  } else if ((heat.growingGrain ?? 1) > COARSE_GRAIN) {
    effects.push({ type: 'remark', key: 'coarseGrain', everyS: 20, text: COARSE_GRAIN_REMARK });
  }
  const quenched = QUENCHED_IN.includes(location) && heat.maxSurfaceK < TEMP_K.ambient + 200;
  if (status.worked && !status.finished && quenched) {
    effects.push({ type: 'status', patch: { finished: true, decorativeGrip: false } }, { type: 'remark', text: QUENCH_FINISHED_REMARK });
  }
  return effects;
}

/** The result line under a finished piece in hand or in a quench. */
export function resultLine(location: PieceLocation, status: Readonly<PieceStatus>, lengthM: number): string | null {
  if (!status.finished || (location !== 'held' && !QUENCHED_IN.includes(location))) return null;
  return `Finished  ·  ${(lengthM * 100).toFixed(1)} cm  ·  ${status.decorativeGrip ? 'Wood and brass' : 'Bare metal'}`;
}
