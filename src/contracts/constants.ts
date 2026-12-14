/** Canonical shared constants (docs/00 §5, docs/07 §1.1). Units: metres, kelvin, seconds, joules. */

export const WORLD = { eyeHeightM: 1.68, anvilFaceHeightM: 0.78 } as const;

export const TEMP_K = {
  ambient: 293,
  faintRed: 750,
  plasticFloor: 850,
  cherry: 1073,
  orange: 1273,
  lemon: 1473,
  white: 1623,
  /** M5: ferrite stops being magnetic (770 °C). The magnet test reads it. */
  curie: 1043,
} as const;

export const SIM = { hz: 20, dt: 0.05 } as const;

export const BILLET = { stations: 48, radial: 16 } as const;

/** The starting bar. */
export const STOCK = { lengthM: 0.3, widthM: 0.024, thicknessM: 0.024, carbonPct: 0.2 } as const;

/** Carbon content per stock grade. Both are on the rack (M5). */
export const STEELS = { mild: { carbonPct: 0.2 }, highCarbon: { carbonPct: 0.8 } } as const;

/** Fraction of bar length (from the tang) where each medium begins; it runs to the tip. */
export const IMMERSION_FROM = { air: 0, hearth: 0.35, anvil: 0.2, water: 0.3, oil: 0.3, plate: 0.2 } as const;

/**
 * M5: the temper plate touches the bar from `fromM` to `toM` along it, measured from the held end (the anchor
 * overhangs the plate's near edge by `fromM`; the plate is `toM − fromM` deep along the bar). The world's plate
 * and its bar anchor must agree with this.
 */
export const PLATE_CONTACT_M = { fromM: 0.06, toM: 0.36 } as const;

/**
 * M5: the most bar, measured back from the tip, that fits under the oil. A longer bar slides back out of the pot
 * so its tip stays off the floor; the world's oil anchor must agree with this.
 */
export const OIL_REACH_M = 0.4;

/** Hammer blow energy range. */
export const STRIKE_ENERGY_J = { light: 15, heavy: 90 } as const;

/**
 * Where a station starts to burn (K). Replay fix B2 (docs/16): `1640 − 100·C` puts both stocks above the hearth's
 * steady plateau (1530 K at 0.9 strokes a second): mild 1620 K, high-carbon 1560 K. Hard pumping still burns both,
 * high-carbon first.
 */
export function burnPointK(carbonPct: number): number {
  return 1640 - 100 * carbonPct;
}

/**
 * Strike v2 phase A (docs/16, docs/17): the steel's working floor (K). Below it a blow is a cold blow, the anvil
 * reads "Too cold" and the advice says to reheat. Carbon raises it: mild (0.2 %) 850 K, `TEMP_K.plasticFloor`;
 * high-carbon (0.8 %) 1000 K, Ac1, as decided in docs/16. Phase C's ductility ramps down over the 150 K below it.
 */
export function forgeFloorK(carbonPct: number): number {
  return TEMP_K.plasticFloor + 250 * Math.max(0, carbonPct - 0.2);
}

/** Strike v2 phase A: from the floor up to here the anvil reads "Cooling, strike now": 75 K for every steel. */
export function coolingBandK(carbonPct: number): number {
  return forgeFloorK(carbonPct) + 75;
}
