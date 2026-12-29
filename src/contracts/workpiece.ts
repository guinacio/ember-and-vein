/**
 * The piece being made: everything about it that outlives a frame and goes into a save.
 *
 * Ownership is unchanged from docs/07 and PLAN.md: the main thread owns everything here, and the
 * simulation worker owns heat, damage and (from M5) phases. Frozen by docs/10 (M0). An agent that needs a
 * change reports it rather than editing this file.
 */
import type { BilletShape, Pattern } from './billet';
import type { Composition, Origin } from './item';

/**
 * Where the piece is. `anvil`, `vise` and `grindstone` also mean the smith is in station focus. `oil` and `plate`
 * are M5's oil pot and temper plate; `vise` and `grindstone` are M6's bench stations.
 */
export type PieceLocation = 'rack' | 'held' | 'hearth' | 'anvil' | 'tub' | 'oil' | 'plate' | 'vise' | 'grindstone';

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

/** M6: the most holes a piece can carry. The drill, `parseHoles` and the billet shader all size from it. */
export const MAX_HOLES = 8;

/**
 * M6: a hole drilled across the piece. Convex outlines cannot hold one, so it lives beside the shape.
 * The position is relative to the station's centroid; when a `remove` moves the centroid, the store moves the hole
 * the other way so it stays put in the material. Strikes leave it round (M2 may ovalise it later).
 */
export interface Hole {
  /** The station holding the hole's centre, and where in that slab: 0 at its tang side, 1 at its tip side. */
  station: number;
  along01: number;
  /** Drilling direction, from the entry face inward: angle from +u toward +v, in [0, 2π). */
  axisRad: number;
  /** Offset of the axis from the station's centroid, along (-sin axisRad, cos axisRad) in the section plane (m). */
  acrossM: number;
  diameterM: number;
  /** Depth drilled so far from the entry face (m). Through once it reaches the section's extent along the axis. */
  depthM: number;
}

/**
 * Base game (docs/04 §8.4): an oval hole for a handle, punched and drifted hot, so no metal is lost. It lives beside the
 * shape, as a drilled `Hole` does. Its axis runs across the bar.
 */
export interface Eye {
  station: number;
  along01: number;
  /** As `Hole.axisRad` and `Hole.acrossM`. */
  axisRad: number;
  acrossM: number;
  /** Opening along the bar and across it (m), at mid depth. */
  lengthM: number;
  widthM: number;
  /** 0 a dent from the punch, 1 through. */
  depth01: number;
}

export interface Workpiece {
  /**
   * Base game: what the metal is made of. `c` then replaces the grade's carbon everywhere. Absent (Free forge): the
   * grade's carbon and nothing else.
   */
  composition?: Composition;
  origin?: Origin;
  /** At most two. */
  eyes?: Eye[];
  /** M6: holes, at most `MAX_HOLES`. Optional, so saves from before M6 still load. */
  holes?: Hole[];
  shape: BilletShape;
  steel: SteelGrade;
  grip: Grip;
  surface: SurfaceState;
  status: PieceStatus;
  /** Optional guide chosen for this piece. Guides only read the piece; they never change a result. */
  guide: Pattern | null;
}
