/**
 * Billet shape contract.
 *
 * Station 0 is the tang end (held by the tongs); station N-1 is the tip.
 * Billet-local mesh coordinates: x = along the bar from the tang (0) to the tip,
 * y = v (thickness axis), z = u (width axis).
 */

import type { Composition } from './item';

export interface BilletShape {
  /** Slab length of each station (m). length = BILLET.stations */
  ds: Float32Array;
  /**
   * Cross-section outline per station: (u, v) metres for each radial vertex, convex, in angular order.
   * length = BILLET.stations * BILLET.radial * 2, indexed [(station * radial + j) * 2 + (0:u | 1:v)]
   */
  section: Float32Array;
  /** Cross-section centres relative to the tong axis, packed (u, v) in metres. */
  offset: Float32Array;
  /** Last slab can be a frustum. Its section is the base and its cap is a scaled copy. */
  endScale?: number;
  /** Shift of the taper's convergence point relative to the last centroid. */
  endBias?: readonly [number, number];
  /** Exposed facets, indexed by station and outgoing outline edge. */
  cutEdges?: Uint8Array;
  trimmed?: boolean;
  /** M6: the tang end is a sawn face (a saw cut kept the tip side), shown as bare metal like a trimmed tip. */
  trimmedTang?: boolean;
  /**
   * Base game (docs/04 §8.3): the turn of each station against the one before it, about u and about v (rad), packed
   * (u, v), length `BILLET.stations * 2`. Station 0's entry is its turn against the tong axis. Absent: a straight bar,
   * which must then give results identical to the last bit to a bar from before bends existed.
   */
  bend?: Float32Array;
}

export interface StockDims {
  lengthM: number;
  widthM: number;
  thicknessM: number;
}

/** What the thermal solver needs to know about the geometry. */
export interface BilletGeometrySummary {
  ds: Float32Array;
  /** Cross-section area per station (m^2) */
  area: Float32Array;
  /** Cross-section perimeter per station (m) */
  perimeter: Float32Array;
}

export type HammerKind = 'face' | 'peen';

/** Guides Free forge cycles through with P. */
export const FORGE_PATTERNS = ['Spatula', 'Paddle', 'Knife', 'Short sword'] as const;
/** Base game: guides for tools and parts (docs/05 §6). The anvil track draws them; the ledger offers them. */
export const TOOL_PATTERNS = [
  'Drill', 'Wedge', 'Feather', 'Gad', 'Chisel', 'Pick', 'Pry bar', 'Nail', 'Bracket', 'Strap hinge', 'Strap', 'Pin',
  'Crank', 'Pruning hook', 'Flat spring', 'Touchmark',
] as const;
export type ForgePattern = (typeof FORGE_PATTERNS)[number];
export type ToolPattern = (typeof TOOL_PATTERNS)[number];
export type Pattern = ForgePattern | ToolPattern;

export interface StrikeInput {
  /** Hit position, metres along the bar from the tang end. */
  atM: number;
  /**
   * Billet roll about its long axis (rad). The renderer applies mesh.rotation.x = rollRad.
   * The blow compresses the cross-section axis (u, v) = (-sin roll, cos roll), with the lower face supported.
   */
  rollRad: number;
  energyJ: number;
  hammer: HammerKind;
  /**
   * Playtest S1 and F7 (docs/15): what the bar rests on. Absent, the blow is the M1 strike: the whole footprint
   * counts as supported. Present, a station off the anvil is first set down toward it (a set-down bend), the
   * footprint is bounded by the support, and the horn spreads the bar.
   */
  rest?: StrikeRest;
  /**
   * Strike v2 (docs/17 §5.1): how the upper die meets the bar. Absent, or any field absent, is today's blow for
   * `hammer`. Phase B reads `yawRad`; phase D reads the rest.
   */
  die?: StrikeDie;
  /**
   * Base game: a blow on metal past the anvil's edge, on the horn or on a hump may bend the bar (`BilletShape.bend`),
   * and an edge spread on one side curls it. True in a Journey. Absent or false: Free forge, where every blow gives
   * exactly the result it gave before.
   */
  bends?: boolean;
}

/** Strike v2: the upper die's orientation over the bar. Every field is optional; see `StrikeInput.die`. */
export interface StrikeDie {
  /**
   * The head's turn about the vertical (rad). 0: the peen's edge lies across the bar, a short contact along it, so
   * it draws. π/2: the edge lies along the bar, so it widens. The face is round and ignores it.
   */
  yawRad?: number;
  /** Phase D: the face tilted across the bar (rad; positive lowers the right-hand side), as `SectionSupport.hammer`. */
  tiltRad?: number;
  /** Phase D: where across the bar the die lands, from the bar's centre line (m; positive toward the smith). */
  acrossM?: number;
  /** Phase D: the face pitched along the bar (rad; positive lowers the side toward the free end), for a taper. */
  pitchRad?: number;
}

/**
 * The lower die, first slice of M2's squeeze between two dies: what the bar rests on under a blow. The anvil rule
 * copies it from the contact solve (`BarContact`, `contracts/handling.ts`) for every blow at the anvil. Arrays have
 * length BILLET.stations, are indexed by station from the tang whichever end is held, and are copies the forge may
 * keep (never the solver's reused buffers).
 */
export interface StrikeRest {
  /** The end in the tongs. The bar is carried from it: resting only toward this end makes a cantilever. */
  held: 'tang' | 'tip';
  /** Gap between each station's underside and the surface below it, along the blow (m); Infinity over nothing. */
  clearanceM: Float32Array;
  /** Share of each station's underside touching the anvil, 0..1. */
  contact01: Float32Array;
  /** The surface under each station, as an index into `SUPPORT_KINDS` (`contracts/handling.ts`). */
  support: Uint8Array;
  /** Base game: the curve of the edge or horn that a bend follows (m). Absent: the anvil's own edge. */
  radiusM?: number;
}

/** Per-station state a blow depends on. Arrays of length BILLET.stations. */
export interface BilletMaterialState {
  surfaceK: Float32Array;
  coreK: Float32Array;
  workHardening: Float32Array;
  /**
   * Strike v2 phase C: the state the damage law reads for the ductility left (docs/17 §4.2), per station, as the
   * snapshot gives it. Absent: sound steel (crack 0, burn 0, grain 1, martensite 0), so a caller without them strikes
   * as before.
   */
  crack?: Float32Array;
  burn?: Float32Array;
  /** Prior austenite grain size index (`SteelPhases.grain`): 1 as supplied, larger is coarser. */
  grain?: Float32Array;
  /** Martensite fraction (`SteelPhases.martensite`). */
  martensite?: Float32Array;
  /**
   * Base game (docs/04 §7): sulphur tears the bar when hot, phosphorus snaps it cold, slag splits it lengthwise.
   * Absent, or all three zero: factors of exactly 1.
   */
  composition?: Composition;
}

/**
 * Strike v2 phase C: why a blow parts the bar (docs/17 §4.3). `through`: a web driven under the parting thickness by
 * a narrow die (the peen, an anvil edge); that is cutting and always parts. `fracture`: a station's crack damage
 * reached 1; it parts only with Real damage on (docs/16 Decisions 1). Base game, only of iron with a `Composition`: what
 * took most of its ductility away. `hotShort`: sulphur. `coldShort`: phosphorus. `slag`: pulled across its strings.
 * `burnt`: burnt in the fire, whatever iron it is.
 */
export type PartCause = 'through' | 'fracture' | 'hotShort' | 'coldShort' | 'slag' | 'burnt';

export interface StrikeResult {
  /** Compressive (log) strain applied per station, >= 0. */
  strain: Float32Array;
  peakStrain: number;
  /** The blow landed on steel below its working floor, `forgeFloorK(carbonPct)` (strike v2 phase A). */
  cold: boolean;
  /** Surface temperature at the hit point. */
  tempAtHitK: number;
  /** Playtest S1: the largest distance any station was set down toward the anvil by this blow (m); absent or 0: none. */
  setDownM?: number;
  /** Playtest S1: blow energy the set-down used (J, part of `StrikeInput.energyJ`); the rest forged the metal. */
  bendJ?: number;
  /**
   * Strike v2 phase C: the crack damage this blow adds per station (ΔD >= 0, docs/17 §4.2), which the worker adds to
   * `crack` (the `strike` command's `crackDelta`). Absent: no damage law ran, and the worker keeps its old cold-crack
   * law.
   */
  damage?: Float32Array;
  /**
   * Strike v2 phase C: the station at which this blow parts the bar, whatever the Real damage setting (the game
   * decides what follows, `game/breaking.ts`); absent, it holds. Always both or neither.
   */
  partAt?: number;
  partCause?: PartCause;
  /**
   * Base game (docs/04 §7): per station, 1 where the blow pulled the bar open across the slag's strings, at a free edge
   * or a hinge. The tears it leaves there may be the slag's doing. Absent: the iron has no `Composition`.
   */
  pulled?: Uint8Array;
}

export interface BilletMeshBuffers {
  /** xyz per vertex, billet-local. */
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
  /** Station index each vertex belongs to, for mapping per-station heat onto vertices. */
  vertexStation: Uint16Array;
  /**
   * M6: the outline edge (0..R-1) whose side face each vertex belongs to, or 255 for an end-cap vertex. With
   * `vertexStation` it maps per-edge data such as surface finish onto vertices. Filled once, never changes.
   */
  vertexEdge: Uint8Array;
  fresh: Float32Array;
}

export interface ForgeApi {
  createStock(dims: StockDims): BilletShape;
  /** Deforms `shape` in place. Volume is conserved per station. */
  applyStrike(shape: BilletShape, state: BilletMaterialState, strike: StrikeInput, carbonPct: number): StrikeResult;
  summarize(shape: BilletShape): BilletGeometrySummary;
  volumeM3(shape: BilletShape): number;
  lengthM(shape: BilletShape): number;
  /** Allocates buffers once; indices and vertexStation are filled here and never change. */
  createMeshBuffers(): BilletMeshBuffers;
  /** Rewrites positions and normals in place. */
  writeMesh(shape: BilletShape, buffers: BilletMeshBuffers): void;
}
