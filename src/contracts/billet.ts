/**
 * Billet shape contract.
 *
 * Station 0 is the tang end (held by the tongs); station N-1 is the tip.
 * Billet-local mesh coordinates: x = along the bar from the tang (0) to the tip,
 * y = v (thickness axis), z = u (width axis).
 */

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

export type Pattern = 'Spatula' | 'Paddle' | 'Knife' | 'Short sword';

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
}

/** Per-station state a blow depends on. Arrays of length BILLET.stations. */
export interface BilletMaterialState {
  surfaceK: Float32Array;
  coreK: Float32Array;
  workHardening: Float32Array;
}

export interface StrikeResult {
  /** Compressive (log) strain applied per station, >= 0. */
  strain: Float32Array;
  peakStrain: number;
  /** The blow landed on steel below TEMP_K.plasticFloor. */
  cold: boolean;
  /** Surface temperature at the hit point. */
  tempAtHitK: number;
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
