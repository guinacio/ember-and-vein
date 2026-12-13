/** Where the bar is, what `E` does about it, and what that means for the heat solver. */
import { IMMERSION_FROM, STOCK } from '../contracts/constants';
import type { Placement } from '../contracts/sim';
import type { InteractableId } from '../contracts/world';
import type { Grip, PieceLocation } from '../contracts/workpiece';
import { freeSpan, TANG_GRIP } from './grip';
import { HEARTH_HELD_M, hearthDrawFor } from './hands';

/** The piece's location (contracts/workpiece.ts). */
export type BilletLocation = PieceLocation;

export interface SessionState {
  /** `anvil` also means the smith is in station focus. */
  location: BilletLocation;
  lit: boolean;
}

export const newSession: SessionState = { location: 'rack', lit: false };

export type SessionAction =
  | { type: 'ignite' }
  | { type: 'take'; from: Exclude<BilletLocation, 'held'> }
  | { type: 'place'; at: Exclude<BilletLocation, 'held'> };

type Station = Exclude<InteractableId, 'bellows'>;

function actionFor(state: SessionState, target: InteractableId | null): SessionAction | null {
  // In station focus the only thing to do with the bar is lift it off.
  if (state.location === 'anvil') return { type: 'take', from: 'anvil' };
  if (target === null || target === 'bellows') return null;
  if (target === 'hearth' && !state.lit) return { type: 'ignite' };
  const station: Station = target;
  if (state.location === 'held') return { type: 'place', at: station };
  if (state.location === station) return { type: 'take', from: station };
  return null;
}

export function use(state: SessionState, target: InteractableId | null): { state: SessionState; action: SessionAction | null } {
  const action = actionFor(state, target);
  if (!action) return { state, action };
  if (action.type === 'ignite') return { state: { ...state, lit: true }, action };
  return { state: { ...state, location: action.type === 'take' ? 'held' : action.at }, action };
}

const PLACE_PROMPT: Record<Station, string> = {
  hearth: 'E — bury the bar in the coals',
  anvil: 'E — lay it on the anvil',
  tub: 'E — plunge it in the tub',
  rack: 'E — set it on the rack',
};

export function promptFor(state: SessionState, target: InteractableId | null, finished = false): string | null {
  if (state.location === 'anvil') {
    const finish = finished ? 'H grip   ·   F remove finish' : 'F finish';
    return `LMB strike   ·   WASD slide   ·   Wheel roll   ·   Q square   ·   RMB tilt   ·   Z angle   ·   X level   ·   R face   ·   G grip   ·   V sight   ·   P guide   ·   C cut   ·   ${finish}   ·   E take`;
  }
  if (target === 'bellows') return 'press and release LMB in a steady rhythm';
  const action = actionFor(state, target);
  if (!action) return null;
  if (action.type === 'ignite') return 'E — strike flint into the kindling';
  if (action.type === 'take' && target === 'hearth') return 'LMB — pump bellows   ·   Wheel — deeper or back   ·   Shift — look closer   ·   E — take the bar';
  if (action.type === 'take') return 'E — take the bar in the tongs';
  return PLACE_PROMPT[action.at as Station];
}

/**
 * What the heat solver sees. Coverage runs from the free end, so it follows the grip. In the hearth and the
 * tub the tongs stay a fixed distance from the rim as the bar grows, so the held part is a fixed length of
 * stock rather than a fixed fraction of the bar. The hand can draw the bar back from that deepest point
 * (`hearthDrawM`, M1), and the part behind the tongs' bite (`grip.fromEndM`) never counts as free.
 */
export function placementFor(
  location: BilletLocation,
  walkSpeed: number,
  grip: Readonly<Grip> = TANG_GRIP,
  lengthM: number = STOCK.lengthM,
  hearthDrawM = 0,
): Placement {
  const medium = location === 'hearth' ? 'hearth' : location === 'anvil' ? 'anvil' : location === 'tub' ? 'water' : 'air';
  let held01: number = IMMERSION_FROM[medium];
  if (medium === 'water') held01 *= STOCK.lengthM / lengthM;
  // M1: the bar behind the tongs' bite is never free, and in the hearth the hand may draw the bar back, exactly
  // as the rig draws it (`hearthDrawFor`).
  if (medium === 'hearth') held01 = (HEARTH_HELD_M + hearthDrawFor(hearthDrawM, lengthM, grip.fromEndM)) / lengthM;
  if (medium !== 'air') held01 += grip.fromEndM / lengthM;
  return {
    medium,
    ...freeSpan(grip, held01),
    airSpeed: location === 'held' ? walkSpeed : 0,
  };
}
