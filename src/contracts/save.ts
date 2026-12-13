/**
 * A saved session: the piece, where it is, where the smith stands, and the worker's state.
 * Stored with structured clone (IndexedDB), so typed arrays are kept as they are.
 * Frozen by docs/10 (M0). Bump `SAVE_VERSION` for any change to this shape.
 */
import type { SimRestore } from './sim';
import type { PieceLocation, Workpiece } from './workpiece';

export const SAVE_VERSION = 1;

export interface SaveGame {
  version: typeof SAVE_VERSION;
  /** ISO 8601 time of the save. */
  savedAt: string;
  piece: Workpiece;
  location: PieceLocation;
  player: { x: number; z: number; yaw: number; pitch: number };
  sim: SimRestore;
}

/** Storage behind the save system. The game uses IndexedDB; tests use memory. */
export interface SaveStore {
  load(): Promise<SaveGame | null>;
  /** Copies `game` before returning: later changes to the objects passed in never reach the store. */
  save(game: SaveGame): Promise<void>;
  clear(): Promise<void>;
}
