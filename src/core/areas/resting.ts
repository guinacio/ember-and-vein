/**
 * A bar that lies about: what the hours since it was put down have made of it. The heat core works that out for the forge,
 * for a trial and for the ledger alike, so a bar laid down red has gone soft by the time anyone asks, and is not as hard as
 * a cold bar full of austenite would be. How warm it is to the hand and to the eye is `cooled` in `game/items/cooling.ts`.
 */
import { TEMP_K } from '../../contracts/constants';
import type { PieceAtRest, PieceItem } from '../../contracts/item';
import type { SimRestore } from '../../contracts/sim';
import type { Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { ironHardness } from '../../forge/chemistry';
import { createSimCore } from '../../sim/simCore';
import { atRest } from '../stations/history';
import { carbonOf } from '../workpiece';

/** This near to the room's heat (K), the hours change nothing more. */
const COLD_K = TEMP_K.ambient + 0.5;

/** A piece as the heat core takes it up. */
export const forSim = (piece: Readonly<Workpiece>, { bar, phases }: Readonly<PieceAtRest>): Omit<SimRestore, 'hearth'> =>
  ({ geometry: forge.summarize(piece.shape), carbonPct: carbonOf(piece), ...ironHardness(piece.composition), bar, ...(phases ? { phases } : {}) });

/** Its heat and its structure at `atH`, after lying in still air; the same object when nothing has changed. */
export function rested({ piece, rest }: Readonly<Pick<PieceItem, 'piece' | 'rest'>>, atH: number): PieceAtRest {
  const hours = atH - rest.atH;
  const { surfaceK, coreK } = rest.bar;
  if (!(hours > 0) || (surfaceK.every((k) => k < COLD_K) && coreK.every((k) => k < COLD_K))) return rest;
  const core = createSimCore();
  core.handle({ type: 'restore', state: { ...forSim(piece, rest), hearth: { lit: false, fire01: 0, bedK: TEMP_K.ambient } } });
  core.handle({ type: 'rest', hours });
  return atRest(core.snapshot(), atH);
}
