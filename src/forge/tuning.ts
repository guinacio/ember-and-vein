/** Tunable constants for billet deformation. Pure data; no behaviour lives here. */
import type { HammerKind } from '../contracts/billet';

/** Temperature-dependent flow stress, docs/07 §3.2. */
export const FLOW = {
  /** Room-temperature flow stress of plain iron (Pa), before the carbon term. */
  sigma0Pa: 320e6,
  /** Fractional flow-stress increase per carbon percent. */
  carbonGainPerPct: 0.9,
  hardeningGain: 0.45,
  refK: 650,
  spanK: 850,
  decay: 4.2,
  maxT01: 1.15,
  /** Share of the core temperature in the effective deformation temperature (rest is surface). */
  coreWeight: 0.35,
} as const;

export const STRIKE = {
  /** Share of blow energy that becomes plastic work in the bar (rest goes to anvil, rebound, sound). */
  efficiency: 0.5,
  /** Largest log strain a single blow may apply to one station. */
  maxStrain: 0.25,
  /** No section may become thinner than this in any direction (m). */
  minThicknessM: 0.003,
  /** Footprint weights beyond this many sigmas are zero. */
  cutoffSigmas: 3,
  /**
   * No station may draw out longer than this (m); past it a blow only spreads the section. The
   * footprint is fixed in metres, so stretched stations would leave gaps no blow reaches. Keep it
   * under twice the peen's cutoff distance. A stand-in for resampling the spine.
   */
  maxStationM: 0.025,
} as const;

export interface HammerProfile {
  /** Share of the compressive strain that goes into length (the rest spreads the section sideways). */
  elongation: number;
  /**
   * The same share with the bar lying along the horn (playtest F7): the horn is a fuller along the bar, and metal
   * moves across a fuller, so most of the strain widens the bar.
   */
  hornElongation: number;
  /** Gaussian footprint sigma along the bar (m). */
  footprintSigmaM: number;
}

export const HAMMERS: Record<HammerKind, HammerProfile> = {
  face: { elongation: 0.5, hornElongation: 0.2, footprintSigmaM: 0.011 },
  peen: { elongation: 0.8, hornElongation: 0.4, footprintSigmaM: 0.0045 },
};

/**
 * The lower die (playtest S1 and F7, docs/15): how what the bar rests on bounds a blow. `restM`, `contactM`,
 * `reachM` and `spanM` mirror `game/contact.ts` (CONTACT_TOL_M, STRIKE_CONTACT_M, BRIDGE_GAP_M, BRIDGE_SPAN_M),
 * which forge may not import; a test holds them equal.
 */
export const SUPPORT = {
  /** A station this close to the surface under it rests on it (m). */
  restM: 0.0005,
  /** A station this close to the surface is struck as lying on it (m): no set-down. */
  contactM: 0.001,
  /**
   * How deep a blow reaches (m): a station under the hammer hanging over more air than this takes no strain. A
   * centimetre, the hollow M1 already drove a hot bar across.
   */
  reachM: 0.01,
  /**
   * Up to this gap a station under the hammer takes its whole share of the blow (m); from here to `reachM` the
   * share falls in a straight line. Soft on purpose: neighbours hovering a millimetre or two (a dent turned down, a
   * station beside one just set down) are forged with the rest instead of standing up as ridges, and no gap is a
   * cliff where a hair's difference switches a station on or off.
   */
  reachFullM: 0.003,
  /**
   * How far along the bar the hammer's face bears on a rest (m), about a face width: a station hovering within
   * `reachM`, every rest it has this close, is carried by the face (M1's bridged and overhung blows).
   */
  spanM: 0.04,
  /**
   * A carried station is set down only when landing it takes no more than this share of the blow; otherwise the
   * blow forges it where it hovers, as in M1, and nothing is bent.
   *
   * Why a share at all: the hit-and-turn draw leaves the bar a few millimetres proud at every blow, and bending
   * 24 mm stock flat each time is a tax on ordinary drawing that no smith feels. Measured over 14 heavy blows at
   * 1200 K with a quarter turn between (length gained): M1 x1.130; always setting down x1.075, 396 J spent on
   * bending, and with two quarter turns the peen forged nothing; with this share x1.125 (25 J bent). Peen, one
   * quarter turn: M1 x1.125, with this share x1.123. A thin hot tip costs about a joule to land, far inside the
   * share, so the playtest's turned-over tip is still set down. At 0.15 the face draw fell to x1.115.
   */
  carriedShare: 0.1,
  /**
   * A station is carried only while it hovers no deeper than this many times the thickness it has left to forge
   * (its thickness along the blow less `STRIKE.minThicknessM`). Past that the blow could do little to it where it
   * hangs, so it is set down first whatever that takes, like any station that is not carried.
   *
   * Found in the browser: a drawn tip turned over came half down with the first blow, then sat arched 8.4 mm up,
   * 5.6 mm thick, between rests 6 mm and 25 mm away. Every blow after was refused as too dear to land (about
   * 40 % of it) and thinned the tip a quarter millimetre in mid-air. At 2 that tip is 1.6 times past the line,
   * and the quarter-turn draws above are unchanged to four figures at 1000, 1200 and 1300 K over 14 and 40 blows
   * (their deepest hover is 7.7 mm under 13 mm of stock). Draws with a half turn between blows change little
   * (peen at 1200 K: x1.120 to x1.099); at 1 they lose most of their length to bending (face: x1.098 to x1.037).
   */
  carriedDepth: 2,
  /** Most plastic hinges one blow forms while it sets the bar down (a cantilever, then three-point hinges). */
  maxHinges: 8,
} as const;

export const MESH = {
  /** Adjacent side faces diverging less than this are smoothed across; more is a hard crease. */
  creaseAngleDeg: 14,
} as const;
