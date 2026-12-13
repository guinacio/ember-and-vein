/** Inspect: turning a held piece over close to the eye. The mouse rotates it; I or E returns. Pure rule. */
import type { StationEffect } from '../../contracts/station';

export interface InspectState {
  /** Roll of the piece in the close view (rad). */
  roll: number;
}

export interface InspectIntents {
  leave: boolean;
  /** Mouse movement this frame (px). */
  dx: number;
  dy: number;
}

/** Where the close view starts: a finished piece is shown flat, work in progress as it lies in the tongs. */
export const inspectStart = (finished: boolean, rollRad: number): InspectState =>
  ({ roll: finished ? -1.32 : rollRad - .64 });

export function stepInspect(state: InspectState, intents: InspectIntents): { state: InspectState; effects: StationEffect[] } {
  if (intents.leave) return { state, effects: [{ type: 'enter', station: 'roam' }] };
  return { state: { roll: state.roll + (intents.dy + intents.dx) * .009 }, effects: [] };
}
