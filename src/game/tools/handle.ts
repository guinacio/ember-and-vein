/** Handles (docs/05 §6.3): splitting and shaving one, driving it home, and how it works loose again. */
import type { TimberItem } from '../../contracts/item';
import { WOODS } from '../../contracts/stuff';
import type { Handle } from '../../contracts/tool';

/** Wetter than this, wood shrinks in the eye. */
const GREEN = 0.25;
/** Wood browns and chars against iron hotter than this (K). */
export const CHARS_K = 470;
export const isGreen = (moisture01: number): boolean => moisture01 > GREEN;

export interface Wood {
  wood: string;
  moisture01: number;
  /** It was a handle already: nothing to split or shave. */
  shaped: boolean;
}

/** Whether a timber would make a handle, and how. */
export const handleWood = ({ wood, form, moisture01, lengthM }: Readonly<TimberItem>): Wood | null =>
  (form === 'billet' || form === 'handle') && lengthM >= 0.25 ? { wood, moisture01, shaped: form === 'handle' } : null;

export interface Fitting {
  kind: Handle['kind'];
  wood: Wood;
  step: 'split' | 'shave' | 'warm' | 'drive' | 'done';
  strokes: number;
  /** Size of the wood against the hole: 1 fills it, more is too thick to go in. */
  size: number;
  driven01: number;
}

const START_SIZE = 1.4;
/** What the hand feels as right. */
const RIGHT = { from: 0.97, to: 1.03 } as const;

export const startFitting = (kind: Handle['kind'], wood: Wood): Fitting => ({
  kind, wood, strokes: 0, driven01: 0, size: wood.shaped ? 1 : START_SIZE, step: wood.shaped ? 'drive' : kind === 'eye' ? 'split' : 'warm',
});

export const feel = ({ size }: Fitting): 'tight' | 'loose' | 'right' => (size > RIGHT.to ? 'tight' : size < RIGHT.from ? 'loose' : 'right');

/** One stroke of the tool the step uses. A harder stroke takes more. */
export function stroke(state: Fitting, power01: number): Fitting {
  const strokes = state.strokes + 1;
  switch (state.step) {
    // Two blows down the grain, or two lays of the hot tang in the drilled hole.
    case 'split':
    case 'warm': return strokes < 2 ? { ...state, strokes } : { ...state, step: state.kind === 'eye' ? 'shave' : 'drive', size: state.kind === 'eye' ? state.size : 1, strokes: 0 };
    case 'shave': return { ...state, strokes, size: state.size - 0.02 - 0.05 * power01 };
    case 'drive': {
      if (feel(state) === 'tight') return { ...state, step: 'shave', strokes: 0, driven01: 0 };
      const driven01 = Math.min(1, state.driven01 + 0.2 + 0.3 * power01);
      return { ...state, strokes, driven01, step: driven01 >= 1 ? 'done' : 'drive' };
    }
    case 'done': return state;
  }
}

/** The player tries the head on it. */
export const tryOn = (state: Fitting): Fitting => (state.step === 'shave' && feel(state) !== 'tight' ? { ...state, step: 'drive', strokes: 0 } : state);

/** What the fit gives. Wood shaved too thin starts loose, and wedging cannot hide much of it. */
export const fitted = ({ kind, wood, size }: Fitting): Handle => ({
  wood: wood.wood, moisture01: wood.moisture01, kind, loose01: Math.min(0.6, Math.max(0, (RIGHT.from - size) * 4)),
});

/** One hard blow's share of working a head off: about 600 for seasoned ash, 100 for green wood, fewer for stiff wood. */
export function loosened(handle: Handle): Handle {
  const springy = WOODS[handle.wood]?.springy ? 1 : 3;
  // Once it can move, it wears itself wider.
  const each = (isGreen(handle.moisture01) ? 6 : 1) * springy * (1 + handle.loose01) / 900;
  return { ...handle, loose01: Math.min(1, handle.loose01 + each) };
}

/** A new wedge takes the play out, not all of it if the wood has shrunk or was cut thin. */
export const wedged = (handle: Handle): Handle => ({ ...handle, loose01: isGreen(handle.moisture01) ? 0.15 : 0 });

export function looseWords(before: number, after: number): string | null {
  if (before < 1 && after >= 1) return 'The head comes off the handle.';
  if (before < 0.75 && after >= 0.75) return 'The head turns on its handle.';
  return before < 0.5 && after >= 0.5 ? 'The head rattles on its handle.' : null;
}
