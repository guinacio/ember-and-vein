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
  /** Gaussian footprint sigma along the bar (m). */
  footprintSigmaM: number;
}

export const HAMMERS: Record<HammerKind, HammerProfile> = {
  face: { elongation: 0.5, footprintSigmaM: 0.011 },
  peen: { elongation: 0.8, footprintSigmaM: 0.0045 },
};

export const MESH = {
  /** Adjacent side faces diverging less than this are smoothed across; more is a hard crease. */
  creaseAngleDeg: 14,
} as const;
