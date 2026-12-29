/** What the Journey itself remembers, and its part of the save (docs/07 §10). */
import type { ItemId } from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import { COMMISSIONS, startCommissions, type CommissionState } from '../../game/journey/commissions';
import { nothingKnown, type Known } from '../../game/journey/known';
import type { RecordLine } from '../../game/journey/record';

/** A piece the player made: which of its kind it was, and its page once it has left. */
export interface Made {
  id: ItemId;
  name: string;
  nth: number;
  /** Blows and dressings it had taken when it got its name: more of them can make something else of it. */
  worked?: number;
  gone?: { to: string; lines: RecordLine[]; numbers: string[] };
}

export interface JourneyState {
  known: Known;
  commissions: CommissionState[];
  /** The letter by the door was read, and the book opened by itself. */
  letterRead: boolean;
  /** The last morning that parcels were looked for. */
  morning: number;
  made: Made[];
  /** Clock hour at which the blade was hung. */
  endedAtH: number | null;
  /** The ledger in plain type. */
  plain: boolean;
}

export const freshState = (): JourneyState => ({
  known: nothingKnown(), commissions: startCommissions(), letterRead: false, morning: 0, made: [], endedAtH: null, plain: false,
});

const VERSION = 1;
export const saveState = (state: JourneyState): SavedPart => ({ version: VERSION, data: state });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Throws when it cannot be read: the record is then left as it is. */
export function readState({ version, data }: SavedPart): JourneyState {
  const fail = (what: string): never => {
    throw new Error(`The saved ledger cannot be read: ${what}`);
  };
  if (version !== VERSION) return fail(`version ${version}`);
  if (!isObj(data) || typeof data.letterRead !== 'boolean' || typeof data.plain !== 'boolean' || !Number.isInteger(data.morning)) return fail('its form');
  const { known, commissions, made, endedAtH } = data;
  if (!isObj(known) || !Array.isArray(known.notes) || !Array.isArray(known.met) || !Array.isArray(known.taps)
    || ![known.roasts, known.smelts, known.seen].every(isObj)) return fail('what was seen');
  if (!Array.isArray(commissions) || commissions.length !== COMMISSIONS.length
    || !commissions.every((one, i) => isObj(one) && one.id === COMMISSIONS[i] && Array.isArray(one.tries) && ['waiting', 'come', 'open', 'done'].includes(String(one.stage)))) return fail('the commissions');
  if (!Array.isArray(made) || !made.every((one) => isObj(one) && Number.isInteger(one.id) && typeof one.name === 'string' && Number.isInteger(one.nth))) return fail('the pieces');
  if (!(endedAtH === null || typeof endedAtH === 'number')) return fail('the ending');
  return structuredClone(data) as unknown as JourneyState;
}
