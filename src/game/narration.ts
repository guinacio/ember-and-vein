/** What the smithy says about the piece whatever station has the smith's hands. Pure rules. */
import { TEMP_K } from '../contracts/constants';
import type { StationEffect } from '../contracts/station';
import type { PieceLocation, PieceStatus } from '../contracts/workpiece';

export interface HeatFacts {
  /** Some station is above its burn point. */
  burning: boolean;
  maxSurfaceK: number;
}

/** Where the piece is quenched: the tub, or (M5) the oil pot. */
const QUENCHED_IN: readonly PieceLocation[] = ['tub', 'oil'];

/** The burning warning, and a worked piece quenched cold counts as finished. */
export function narrate(heat: HeatFacts, location: PieceLocation, status: Readonly<PieceStatus>): StationEffect[] {
  const effects: StationEffect[] = [];
  if (heat.burning) {
    effects.push({ type: 'remark', key: 'burning', everyS: 12, text: 'White sparks leap from the coals — the iron is burning!' });
  }
  const quenched = QUENCHED_IN.includes(location) && heat.maxSurfaceK < TEMP_K.ambient + 200;
  if (status.worked && !status.finished && quenched) {
    effects.push({ type: 'status', patch: { finished: true } }, { type: 'remark', text: 'Finished. Press I to inspect the piece in hand.' });
  }
  return effects;
}

/** The result line under a finished piece in hand or in a quench. */
export function resultLine(location: PieceLocation, status: Readonly<PieceStatus>, lengthM: number): string | null {
  if (!status.finished || (location !== 'held' && !QUENCHED_IN.includes(location))) return null;
  return `Finished  ·  ${(lengthM * 100).toFixed(1)} cm  ·  ${status.decorativeGrip ? 'Wood and brass' : 'Bare metal'}`;
}
