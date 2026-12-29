/** The workshop's part of a Journey's save (docs/07 §10). */
import type { NewItem } from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import type { PlaceId } from '../../contracts/place';
import { BUILDS } from './builds';
import type { Fuel } from './hearth';
import type { Site } from './site';

export interface WorkshopState {
  sites: Site[];
  /** Number of the next piece of furniture. */
  nextId: number;
  fuel: Fuel;
  /** Trees felled, by wood, and props stood in the mine. */
  felled: { larch: number; oak: number; ash: number };
  props: number;
  /** The timber they are of, by the prop's number. */
  stood: { id: number; parts: NewItem[] }[];
  barrow: { place: PlaceId; x: number; y: number; z: number; yaw: number } | null;
  /** The hour that wet joints and the fire have lived up to, and the hour that timber has. */
  atH: number;
  driedAtH: number;
}

const VERSION = 1;
export const saveWorkshop = (state: Readonly<WorkshopState>): SavedPart => ({ version: VERSION, data: state });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const hasNumbers = (x: unknown, keys: readonly string[]): boolean => isObj(x) && keys.every((key) => isNum(x[key]));
const POSE = ['x', 'y', 'z', 'yaw'];

const isSite = (x: unknown): boolean => {
  if (!isObj(x) || typeof x.id !== 'string' || !hasNumbers(x.at, POSE) || !isNum(x.acts) || !(x.shrinksH === null || isNum(x.shrinksH))) return false;
  const build = BUILDS.find((one) => one.id === x.build);
  return !!build && Array.isArray(x.steps) && x.steps.length <= build.steps.length
    && x.steps.every((step) => isObj(step) && isNum(step.wetH) && typeof step.cracked === 'boolean' && Array.isArray(step.used) && (step.used as NewItem[]).every(isObj));
};

/** Throws when it cannot be read. */
export function readWorkshop({ version, data: saved }: SavedPart): WorkshopState {
  if (version !== VERSION) throw new Error(`The workshop was saved as version ${version}; this game reads ${VERSION}`);
  // The first saves do not say what timber stands in the mine.
  const data = isObj(saved) ? { stood: [], ...saved } : saved;
  const good = isObj(data) && Array.isArray(data.sites) && data.sites.every(isSite) && hasNumbers(data, ['nextId', 'props', 'atH', 'driedAtH'])
    && Array.isArray(data.stood) && data.stood.every((one) => isObj(one) && isNum(one.id) && Array.isArray(one.parts) && one.parts.every(isObj))
    && hasNumbers(data.fuel, ['charcoal', 'cordwood']) && hasNumbers(data.felled, ['larch', 'oak', 'ash'])
    && (data.barrow === null || (hasNumbers(data.barrow, POSE) && ['smithy', 'mine'].includes((data.barrow as { place: string }).place)));
  if (!good) throw new Error('The saved workshop has the wrong form');
  return structuredClone(data) as unknown as WorkshopState;
}
