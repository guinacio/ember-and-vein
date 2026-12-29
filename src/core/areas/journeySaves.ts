/** Where a Journey is kept: beside Free forge's save, under a key of its own (docs/07 §10). */
import { JOURNEY_SAVE_VERSION, SAVE_PARTS, type JourneySave } from '../../contracts/journey';
import { indexedDbRecord, type RawRecord, type Saves } from '../save';

export const JOURNEY_KEY = 'journey';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** The header of a Journey save. What is in the parts is for their owners to judge. Throws when it is not one. */
export function readJourney(raw: unknown): JourneySave {
  const fail = (what: string): never => {
    throw new Error(`The saved Journey cannot be read: ${what}`);
  };
  if (!isObj(raw)) return fail('it is not a record');
  if (raw.version !== JOURNEY_SAVE_VERSION) return fail(`version ${String(raw.version)}`);
  if (!finite(raw.atH) || raw.atH < 0 || !finite(raw.rockAtH)) return fail('the clock');
  if (raw.place !== 'smithy' && raw.place !== 'mine') return fail('the place');
  const { stance, parts } = raw;
  if (!isObj(stance) || ![stance.x, stance.y, stance.z, stance.yaw, stance.pitch].every(finite)) return fail('where the player stood');
  if (!isObj(parts)) return fail('the parts');
  for (const [id, part] of Object.entries(parts)) {
    if (!(SAVE_PARTS as readonly string[]).includes(id) || !isObj(part) || !finite(part.version)) return fail(`the part "${id}"`);
  }
  return raw as unknown as JourneySave;
}

/** A save that cannot be read is never cleared: `load` rejects, and `beginLoad` then keeps the game from writing. */
export function createJourneySaves(record: RawRecord = indexedDbRecord(JOURNEY_KEY)): Saves<JourneySave> {
  return {
    async load() {
      const raw = await record.read();
      return raw === undefined ? null : readJourney(raw);
    },
    save: (journey) => record.write(journey),
    clear: () => record.clear(),
  };
}
