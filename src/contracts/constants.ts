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

/** Hammer blow energy range. */
export const STRIKE_ENERGY_J = { light: 15, heavy: 90 } as const;

export function burnPointK(carbonPct: number): number {
  return 1660 - 220 * carbonPct;
}
