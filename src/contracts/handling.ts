/**
 * Handling the bar at the anvil (M1): the pose the tongs hand asks for, and what the bar rests on.
 *
 * All positions are in the anvil-local frame of `contracts/anvil.ts` (metres; +x toward the heel, +y up, +z toward
 * the smith; the face top is y = 0). The tongs are always on the smith's left, so the bar runs +x from its held
 * end. With the tang grip the held end is station 0; with the tip grip it is the tip and the material is reversed.
 * Material positions elsewhere stay "metres from the tang".
 */

/** The pose the hands ask for. Roll is the hand's (shared by every station) and is not part of it. */
export interface BarPose {
  /** Held end along the anvil (m). */
  x: number;
  /** Bar centre line across the anvil (m), + toward the smith. */
  z: number;
  /** Pitch about the tong end (rad). Positive raises the tong end, so the free end dips. */
  tiltRad: number;
  /**
   * Base game: the bar lies across the anvil, its free end away from the smith, to be bent over the horn or a long edge.
   * `x` and `z` are then where the held end's axis meets the anvil's length, and how near the smith it is.
   */
  across?: boolean;
}

/** What lies under a station, in `BarContact.support` order. */
export const SUPPORT_KINDS = ['none', 'face', 'nearEdge', 'farEdge', 'step', 'horn', 'hardy', 'pritchel'] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

/**
 * The bar resting on the anvil in a given pose. Per-station arrays have length BILLET.stations and are indexed by
 * station (from the tang), whichever end is held. M2's die-squeeze strike reads this as the lower die.
 */
export interface BarContact {
  /** Height of the tong axis at the held end (m): the lowest at which no part of the bar is inside the anvil. */
  heldY: number;
  /** Nothing touches: the tongs carry the bar level with the face plane. */
  floating: boolean;
  /** Length of bar beyond the last touching station toward the free end (m); the whole bar when floating. */
  overhangM: number;
  /** Gap between the station's underside and the surface below it (m); Infinity over nothing. */
  clearanceM: Float32Array;
  /** Share of the station's underside touching, 0..1. */
  contact01: Float32Array;
  /** Index into SUPPORT_KINDS: the touching surface, else the surface (or hole) under the station. */
  support: Uint8Array;
  /** Height of that surface under the station (m); NaN over nothing. */
  surfaceY: Float32Array;
  /** Distance along the bar to the nearest touching station (m); 0 when touching, Infinity when nothing touches. */
  spanM: Float32Array;
  /** Height of the station's underside at its middle (m). */
  bottomY: Float32Array;
}
