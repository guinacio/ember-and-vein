/**
 * Tools as the rock, the wood and the trials feel them (docs/03 §4.1, docs/05 §6).
 *
 * The rock never sees a piece, only an edge. `game/tools` turns an item into a `ToolEdge` and turns the wear that comes
 * back into changes to the piece. Frozen for the base game (docs/19).
 */

/** The working end of a tool. */
export interface ToolEdge {
  /** Vickers hardness at the edge. Plain iron is about 110, phosphoric iron 180, a tempered drill 600. */
  hardnessHV: number;
  /** How much of a hard blow the edge takes without losing a flake: 0 glass, 1 soft iron. */
  toughness01: number;
  /** Roundness of the edge (m): 0.0002 keen, 0.003 blunt. */
  radiusM: number;
  /** Included angle of the bit (rad). */
  angleRad: number;
  /** Length of the edge across the tool (m). A point is as wide as it is thick. */
  widthM: number;
  /** Everything that moves with the blow (kg). */
  massKg: number;
}

/** Iron as tough as this gives, and does not break. */
const GIVES01 = 0.8;
const RISES_FROM01 = 0.7;
/**
 * What a `toughness01` means for a blow that could break the tool: the share of a load that brittle iron would need. In step
 * with the toughness while the iron is brittle, then steeply up to never for iron that gives, so that no hair of phosphorus
 * or of hardness turns rope into glass. One rule for the rock and for the trials.
 */
export const breaking = (toughness01: number): number =>
  (toughness01 >= GIVES01 ? Infinity : toughness01 * Math.max(1, (GIVES01 - RISES_FROM01) / (GIVES01 - toughness01)));

/** What a blow did to the edge and to the struck end. All zero for a blow that did nothing to the tool. */
export interface ToolWear {
  /** Growth of the edge radius (m). */
  dullM: number;
  /** Depth of a flake lost from the edge (m). */
  chipM: number;
  /** How far the edge or the tool bent (rad). */
  bendRad: number;
  /** Spread of the struck head (m). */
  mushroomM: number;
  /** The tool broke in use. */
  broke?: 'edge' | 'body' | 'head';
}

export interface Handle {
  /** A key of `WOODS`. */
  wood: string;
  moisture01: number;
  kind: 'eye' | 'tang';
  /** 0 firm, 0.5 rattles, 1 the head comes off. */
  loose01: number;
}

/** How good a set of parts is: the numbers of the first one, which the rest copy (docs/05 §6.1). */
export interface PartQuality {
  hardnessHV: number;
  toughness01: number;
  /** How close the first one came to its shape, 0..1. */
  fit01: number;
  /** Composition of the iron (mass percent), for what breaks and why. */
  c: number;
  s: number;
  p: number;
  slag: number;
}
