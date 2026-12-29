/** Where the bar is, what `E` does about it, and what that means for the heat solver. */
import type { BilletShape } from '../contracts/billet';
import { IMMERSION_FROM, STOCK } from '../contracts/constants';
import type { Placement } from '../contracts/sim';
import { isBent } from '../contracts/spine';
import type { StationId } from '../contracts/station';
import type { InteractableId } from '../contracts/world';
import type { Grip, PieceLocation } from '../contracts/workpiece';
import { metalAtReach } from './spine';
import { freeSpan, fromHeld, TANG_GRIP } from './grip';
import { dipUnderM, flatLayM, hearthHeldOutM } from './hands';
import { hearthPrompt } from './heat';
import { plateWindow } from './temper';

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
  | { type: 'place'; at: Exclude<BilletLocation, 'held'> }
  /** M5: touch the magnet on its chain to the bar in the tongs. */
  | { type: 'magnet' };

/** Places the bar can rest: every interactable except the bellows and the magnet. */
type Station = Exclude<InteractableId, 'bellows' | 'magnet'>;

/** Quenches where Shift+E lays the piece in flat instead of tip-first (M5). */
export const QUENCHES: readonly BilletLocation[] = ['tub', 'oil'];

/** Where the piece puts the smith in station focus, and which station that is. */
export const FOCUS_STATION: Partial<Record<BilletLocation, StationId>> = { anvil: 'anvil', vise: 'vise', grindstone: 'grindstone' };

/** What `E` does with the reticle on `target`, or null. */
export function actionFor(state: SessionState, target: InteractableId | null): SessionAction | null {
  // In station focus the only thing to do with the bar is lift it off.
  if (state.location === 'anvil') return { type: 'take', from: 'anvil' };
  if (state.location === 'vise' || state.location === 'grindstone') return { type: 'take', from: state.location };
  if (target === null || target === 'bellows') return null;
  if (target === 'magnet') return state.location === 'held' ? { type: 'magnet' } : null;
  if (target === 'hearth' && !state.lit) return { type: 'ignite' };
  const station: Station = target;
  if (state.location === 'held') return { type: 'place', at: station };
  if (state.location === station) return { type: 'take', from: station };
  return null;
}

export function use(state: SessionState, target: InteractableId | null): { state: SessionState; action: SessionAction | null } {
  const action = actionFor(state, target);
  if (!action || action.type === 'magnet') return { state, action };
  if (action.type === 'ignite') return { state: { ...state, lit: true }, action };
  return { state: { ...state, location: action.type === 'take' ? 'held' : action.at }, action };
}

/** docs/18 H4: each click is a whole stroke (`stepBellows`), so the rhythm is all the smith has to keep. */
export const BELLOWS_PROMPT = 'LMB — pump the bellows: each click is a full stroke; keep a slow, steady rhythm';

const PLACE_PROMPT: Record<Station, string> = {
  hearth: 'E — bury the bar in the coals',
  anvil: 'E — lay it on the anvil',
  tub: 'E — plunge it in the tub',
  rack: 'E — set it on the rack',
  oil: 'E — quench it in the oil',
  plate: 'E — lay it on the temper plate',
  vise: 'E — clamp it in the vise',
  grindstone: 'E — take it to the grindstone',
};

export function promptFor(state: SessionState, target: InteractableId | null, finished = false): string | null {
  if (state.location === 'anvil') {
    const finish = finished ? 'H grip   ·   F remove finish' : 'F finish';
    return `Mouse aim   ·   LMB strike   ·   A / D slide along   ·   W / S push across   ·   Wheel roll   ·   Q square   ·   RMB tilt   ·   Z angle   ·   X level   ·   R face   ·   G grip   ·   V sight   ·   P guide   ·   C cut   ·   ${finish}   ·   E take`;
  }
  if (target === 'bellows') return BELLOWS_PROMPT;
  const action = actionFor(state, target);
  if (!action) return null;
  if (action.type === 'ignite') return 'E — strike flint into the kindling';
  if (action.type === 'magnet') return 'E — touch the magnet to the steel';
  if (action.type === 'take' && target === 'hearth') return hearthPrompt();
  if (action.type === 'take') return 'E — take the bar in the tongs';
  const place = PLACE_PROMPT[action.at as Station];
  return QUENCHES.includes(action.at) ? `${place}   ·   Shift+E — lay it in flat` : place;
}

/**
 * What the heat solver sees. Coverage runs from the free end, so it follows the grip. In the hearth and the
 * tub the tongs stay a fixed distance from the rim as the bar grows, so the held part is a fixed length of
 * stock rather than a fixed fraction of the bar (a piece shorter than stock keeps less out). The hand can draw the bar back from that deepest point
 * (`hearthDrawM`, M1), and the part behind the tongs' bite (`grip.fromEndM`) never counts as free.
 *
 * On the anvil (playtest F6) the anvil draws heat only where the bar touches it: `anvilSpan` is that span
 * (`touchSpan` in `game/contact.ts`), or null when nothing touches. Left out, the anvil covers the bar from
 * IMMERSION_FROM.anvil to the free end, as it did before the contact was known.
 */
export function placementFor(
  location: BilletLocation,
  walkSpeed: number,
  grip: Readonly<Grip> = TANG_GRIP,
  lengthM: number = STOCK.lengthM,
  hearthDrawM = 0,
  /** M5: how the piece went into the tub or the oil. */
  plunge: 'edge' | 'flat' = 'edge',
  /** F6: where the bar touches the anvil, as fractions from the tang; null when it touches nowhere. */
  anvilSpan?: { from01: number; to01: number } | null,
  /** docs/18 Q1: how much of the bar the hand holds under a tip-first dip (m); null for a full dip (`dipUnderM`). */
  quenchDepthM: number | null | undefined = null,
): Placement {
  const medium = MEDIUM[location];
  let held01: number = IMMERSION_FROM[medium];
  // M1: the bar behind the tongs' bite is never free, and in the hearth the hand may draw the bar back, exactly
  // as the rig draws it. docs/18 H2: a short bar's stand-off is the tongs' jaws, not a stock bar's (`hearthHeldOutM`).
  if (medium === 'hearth') held01 = hearthHeldOutM(hearthDrawM, lengthM, grip.fromEndM) / lengthM;
  if (medium !== 'air') held01 += grip.fromEndM / lengthM;
  // Q1: a tip-first dip puts under what the hand holds there; a flat lay goes in whole (round 6 F4).
  if (medium === 'water' || medium === 'oil') {
    held01 = 1 - (plunge === 'flat' ? flatLayM(medium, lengthM) : dipUnderM(quenchDepthM, medium, lengthM, grip.fromEndM)) / lengthM;
  }
  const placement: Placement = {
    medium,
    // The plate is a fixed size: it touches only the metal lying on it (a long bar's last 30 cm, docs/18 Q3).
    ...(medium === 'plate'
      ? plateWindow(grip, lengthM)
      : medium === 'anvil' && anvilSpan !== undefined
        // An empty span is no contact: the whole bar cools in the air.
        ? { from01: anvilSpan?.from01 ?? 0, to01: anvilSpan?.to01 ?? 0 }
        : freeSpan(grip, held01)),
    airSpeed: location === 'held' ? walkSpeed : 0,
  };
  // Only a flat quench carries the plunge (the worker's default is edge-first), so every other placement keeps
  // today's exact shape.
  if ((medium === 'water' || medium === 'oil') && plunge === 'flat') placement.plunge = 'flat';
  return placement;
}

/** `placement` for a bent bar: the coals, the bath and the plate reach as far as they do, and what lies there is what the bend brings there. */
export function placementOnBend(placement: Placement, shape: Readonly<BilletShape>, grip: Readonly<Grip>, lengthM: number): Placement {
  if (placement.medium === 'air' || placement.medium === 'anvil' || !isBent(shape)) return placement;
  const moved = (from01: number) => {
    const reachM = fromHeld(grip, lengthM, from01 * lengthM);
    return from01 <= 0 || from01 >= 1 ? from01 : fromHeld(grip, lengthM, Math.min(lengthM, metalAtReach(shape, grip, reachM))) / lengthM;
  };
  return { ...placement, from01: moved(placement.from01), to01: moved(placement.to01) };
}

const MEDIUM: Record<BilletLocation, Placement['medium']> = {
  rack: 'air', held: 'air', hearth: 'hearth', anvil: 'anvil', tub: 'water', oil: 'oil', plate: 'plate',
  vise: 'air', grindstone: 'air',
};
