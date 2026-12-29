/** What the mine remembers besides the rock and the items, and its part of the save (docs/07 §10). */
import type { SavedPart } from '../../contracts/journey';
import type { PlaceId } from '../../contracts/place';
import type { Vec3 } from '../../contracts/rock';

/** Everything is black: what is said in the morning, and where the rock came down on the player, if it was that. */
export interface Black {
  why: string;
  under: { place: PlaceId; at: Vec3 } | null;
}

export interface MineState {
  /** Until the player is found. */
  black: Black | null;
  /** The air put the lamp out, and nobody has lit it again. */
  lampOut: boolean;
}

export const freshState = (): MineState => ({ black: null, lampOut: false });

const VERSION = 1;
/** A copy, from this moment: `black` is replaced and never changed. */
export const saveState = (state: Readonly<MineState>): SavedPart => ({ version: VERSION, data: { ...state } });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isPoint = (x: unknown): x is Vec3 => Array.isArray(x) && x.length === 3 && x.every(Number.isFinite);
const isBlack = (x: unknown): x is Black => isObj(x) && typeof x.why === 'string'
  && (x.under === null || (isObj(x.under) && (x.under.place === 'mine' || x.under.place === 'smithy') && isPoint(x.under.at)));

/** Throws when it cannot be read: the record is then left as it is. */
export function readState({ version, data }: SavedPart): MineState {
  const fail = (what: string): never => {
    throw new Error(`What the mine remembers cannot be read: ${what}`);
  };
  if (version !== VERSION) return fail(`version ${version}`);
  if (!isObj(data) || typeof data.lampOut !== 'boolean') return fail('its form');
  const { black, lampOut } = data;
  if (black !== null && !isBlack(black)) return fail('what befell the player');
  return { black: structuredClone(black), lampOut };
}
