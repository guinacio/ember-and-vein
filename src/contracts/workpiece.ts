/**
 * The piece being made: everything about it that outlives a frame and goes into a save.
 *
 * Ownership is unchanged from docs/07 and PLAN.md: the main thread owns everything here, and the
 * simulation worker owns heat, damage and (from M5) phases. Frozen by docs/10 (M0). An agent that needs a
 * change reports it rather than editing this file.
 */
import type { BilletShape, Pattern } from './billet';

/** Where the piece is. `anvil` also means the smith is in station focus. `oil` and `plate` are M5's oil pot and temper plate. */
export type PieceLocation = 'rack' | 'held' | 'hearth' | 'anvil' | 'tub' | 'oil' | 'plate';

/** Stock on the rack. Carbon content per grade lives in `STEELS` (constants.ts). */
export type SteelGrade = 'mild' | 'highCarbon';

/** Station 0 is always the tang end of the material, whichever end is held. */
export type BarEnd = 'tang' | 'tip';

export interface Grip {
  /** The end the tongs hold. */
  end: BarEnd;
  /** Distance from that end to the centre of the tong bite (m). 0 = jaws at the very end. */
  fromEndM: number;
}

/**
 * Surface finish, lowest to highest. M0 only stores it; M6 renders and changes it.
 * A cut facet (`BilletShape.cutEdges`) is fresh metal regardless of this value until M6 merges the two.
 */
export const FINISH = { scale: 0, forged: 1, filed: 2, ground: 3, polished: 4 } as const;
export type FinishLevel = (typeof FINISH)[keyof typeof FINISH];

export interface SurfaceState {
  /** FinishLevel per station and outgoing outline edge, indexed like `BilletShape.cutEdges` (N * R). */
  finish: Uint8Array;
}

/** Player-facing status carried over from today's loop. M7 replaces `decorativeGrip` with real parts. */
export interface PieceStatus {
  /** Changed by striking or cutting since it left the rack. */
  worked: boolean;
  /** The player declared it done (or it was worked and then quenched). */
  finished: boolean;
  /** Show the optional wood and brass grip on a finished piece. */
  decorativeGrip: boolean;
}

export interface Workpiece {
  shape: BilletShape;
  steel: SteelGrade;
  grip: Grip;
  surface: SurfaceState;
  status: PieceStatus;
  /** Optional guide chosen for this piece. Guides only read the piece; they never change a result. */
  guide: Pattern | null;
}
