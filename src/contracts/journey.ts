/**
 * The Journey's shared facts: the clock, what happened, and the save (docs/06, docs/07 §9 and §10).
 *
 * Frozen for the base game (docs/19).
 */
import type { ItemId } from './item';
import type { PlaceId, Stance } from './place';

/** The day. J owns it; everyone else reads it. */
export interface Clock {
  /** Hours since midnight before the first morning: day 1 starts at 6. It only grows. */
  readonly atH: number;
  readonly day: number;
  /** 0..24. */
  readonly hour: number;
}

export const DAY = {
  startH: 6,
  /** Ten minutes of the day for each real one. */
  hoursPerRealS: 10 / 3600,
  /** Resting moves to this hour of the next morning. */
  wakeH: 6,
} as const;

/**
 * Something that happened and that a person standing there could have noticed. Every area emits these; J alone turns
 * them into notes, records and letters. They say what was seen, never why: the ledger must not know more than the
 * player does. New kinds are added by the lead.
 */
export type Happening =
  // The mine
  | { type: 'dug'; stuff: string; massKg: number; tool?: ItemId }
  | { type: 'split'; plane: 'along' | 'beside' | 'across'; clean: boolean; tools: ItemId[] }
  | { type: 'tapped'; sound: 'ring' | 'knock' | 'drum' | 'rattle'; x: number; y: number; z: number }
  | { type: 'roofWarned'; level: 1 | 2 | 3 }
  | { type: 'roofFell'; hitPlayer: boolean }
  | { type: 'fainted' }
  | { type: 'fireSet'; massKg: number }
  | { type: 'lampSank'; oxygen: number }
  | { type: 'toolFailed'; tool: ItemId; how: 'dulled' | 'chipped' | 'bent' | 'snapped' | 'headSpread' | 'cameLoose' }
  // Fire and ore
  | { type: 'clampOpened'; when: 'early' | 'right' | 'late'; charcoalKg: number }
  | { type: 'roasted'; stuff: string; stopped: 'haze' | 'clear' | 'fused' }
  | { type: 'smelted'; smelt: number; ore: string; bloomKg: number; burn: 'cold' | 'good' | 'castLumps'; tapped: boolean }
  | { type: 'bloomBroke'; hard: boolean }
  | { type: 'folded'; took: boolean; folds: number }
  | { type: 'steeled'; thicknessM: number; sealed: boolean }
  // The anvil
  | { type: 'tore'; item: ItemId; tempK: number; look: 'raggedHot' | 'flatCold' | 'alongTheBar' | 'burnt' | 'overworked' }
  | { type: 'finished'; item: ItemId }
  | { type: 'parted'; item: ItemId }
  | { type: 'quenched'; item: ItemId; in: 'water' | 'oil'; cracked: boolean; came: 'hard' | 'partly' | 'soft' }
  | { type: 'tempered'; item: ItemId; peakK: number }
  // The workshop
  | { type: 'built'; build: string }
  | { type: 'mortarFailed' }
  | { type: 'handled'; item: ItemId; wood: string; green: boolean }
  | { type: 'hung'; item: ItemId; holder: string };

/** The owners of a Journey save's parts. Each has its own version and parser. */
export const SAVE_PARTS = ['items', 'smithy', 'rock', 'mine', 'smelting', 'building', 'journey'] as const;
export type SavePartId = (typeof SAVE_PARTS)[number];

export interface SavedPart {
  version: number;
  /** Plain data and typed arrays, for structured clone. */
  data: unknown;
}

export const JOURNEY_SAVE_VERSION = 1;

export interface JourneySave {
  version: typeof JOURNEY_SAVE_VERSION;
  /** ISO 8601 time of the save. */
  savedAt: string;
  atH: number;
  /** The hour the rock has lived up to. It sleeps while the player is away from it, and catches up when it wakes. */
  rockAtH: number;
  place: PlaceId;
  stance: Stance;
  /** A part that is missing starts fresh; one its owner cannot read stops the game from saving over this record. */
  parts: Partial<Record<SavePartId, SavedPart>>;
}
