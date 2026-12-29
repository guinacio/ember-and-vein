/**
 * A saved session: the piece, where it is, where the smith stands, and the worker's state.
 * Stored with structured clone (IndexedDB), so typed arrays are kept as they are.
 * Frozen by docs/10 (M0). Bump `SAVE_VERSION` for any change to this shape.
 * Version 2 (M5) adds the steel's phases and the temper plate; `parseSave` migrates a version 1 save.
 * Version 3 (strike v2 phase C) keeps the shape, but `crack` is filled by a new damage law under which 1 parts the
 * bar; `parseSave` rescales the crack of a version 1 or 2 save by `CRACK_RESCALE_V3` (docs/17 §7.3).
 */
import type { SimRestore } from './sim';
import type { PieceLocation, Workpiece } from './workpiece';

export const SAVE_VERSION = 3;

/** An older save's crack, made under the old law, is this much of a crack under the new one: 0.89 loads as 0.267. */
export const CRACK_RESCALE_V3 = 0.3;

/**
 * What a save carries for the worker. A version 2 save written by the game always has `phases`; a version 1 save
 * migrated by `parseSave` has none, so the worker starts them as fresh annealed stock, which every v1 piece was.
 */
export type SavedSim = SimRestore & { hearth: SimRestore['hearth'] & { plateK: number } };

export interface SaveGame {
  version: typeof SAVE_VERSION;
  /** ISO 8601 time of the save. */
  savedAt: string;
  piece: Workpiece;
  location: PieceLocation;
  player: { x: number; z: number; yaw: number; pitch: number };
  sim: SavedSim;
  /**
   * docs/18 review: how the hand holds the piece, where the location alone does not say. `quenchDepthM` is the dip
   * depth at the tub or the oil pot (m of bar under, from the free end); null or absent is a full dip, and the bar's whole
   * length, which no tip-first dip reaches, is a piece laid in flat. Written wherever the piece is, whenever a depth is
   * set. Absent in older version 3 saves, which load as a full dip.
   */
  hold?: { quenchDepthM: number | null };
}

/** Storage behind the save system. The game uses IndexedDB; tests use memory. */
export interface SaveStore {
  load(): Promise<SaveGame | null>;
  /** Copies `game` before returning: later changes to the objects passed in never reach the store. */
  save(game: SaveGame): Promise<void>;
  clear(): Promise<void>;
}
