/**
 * Every game-feel constant of the simulation lives here.
 *
 * Physical values come from docs/04 §2–§3 and docs/07 §4. Where a value departs from real physics to
 * meet the POC feel targets, the multiplier is named `*_GAIN` and documented on the line.
 */

/** Steel. */
export const STEEL = {
  densityKgM3: 7850,
  /** cp(T) = base + slope·(T − 293), clamped. Magnetic peak omitted. */
  cpBase: 450,
  cpSlope: 0.2,
  cpMax: 700,
  /** k(T, C) = base − slope·(T − 300) − carbon·C%, clipped at min (doc 07 §4.1). */
  kBase: 48,
  kSlope: 0.021,
  kCarbon: 8.5,
  kMin: 22,
  /** Upper bound of k, used for the stability estimate. */
  kMax: 48,
  /** Emissivity: bright steel → oxidised scale (doc 07 §4.1). */
  emissivityBare: 0.28,
  emissivityScaled: 0.85,
  /** Node temperature clamp (doc 04 §2.1). */
  minK: 250,
  maxK: 2200,
} as const;

export const STEFAN_BOLTZMANN = 5.670374e-8;

/** Two-shell split of each station. */
export const SHELLS = {
  /** Mass fraction of the surface node. */
  surfaceMassFraction: 0.5,
  /** Floor of the surface↔core conduction distance (m), keeps very thin sections finite. */
  minCoreDistanceM: 2e-4,
} as const;

/** Floors that keep degenerate geometry finite. */
export const GEOMETRY_FLOOR = {
  dsM: 1e-4,
  areaM2: 1e-7,
  perimeterM: 1e-3,
} as const;

export const AIR = {
  /** h = base + perSqrtSpeed·sqrt(airSpeed) (doc 07 §4.1). */
  hBase: 12,
  hPerSqrtSpeed: 14.5,
  /** Draft that is always present in the smithy (m/s). */
  draftSpeed: 0,
} as const;

export const HEARTH = {
  // Effective heat capacity of the coals and surrounding masonry.
  capacityJPerK: 6500,
  /** Fire takes this long to go from kindling to established (s). */
  fireGrowS: 3.5,
  /** Bed relaxation: it rises faster than it falls. */
  riseTauS: 6,
  fallTauS: 25,
  /** Bed target with no air: smouldering embers. */
  embersK: 950,
  /** Bed target at flow = peakFlow (hard pumping, past the burn point of mild steel). */
  peakK: 1720,
  peakFlow: 1.0,
  /** Shape of the rise from embers to peak: target = embers + (peak − embers)·(flow/peakFlow)^exp. */
  flowExponent: 0.9,
  /** Over-pumping (cold blast): the target falls this many K per unit of flow above peakFlow. */
  coldBlastKPerFlow: 2000,
  /** Lowest target while lit (still burning embers). */
  coldBlastFloorK: 800,
  /** Flow accepted from commands. */
  maxFlow: 2,
  /** Bar ↔ coal bed convection/contact: h = base + perFlow·min(flow, peakFlow) (W/m²K). */
  hBedBase: 40,
  hBedPerFlow: 160,
  /** Emissivity of the glowing bed, combined with the bar's (grey two-surface). */
  bedEmissivity: 0.9,
  /**
   * Game-feel multiplier on all bed→bar heat transfer. Real buried-in-coal heating of 24 mm stock to
   * orange takes ~2–3 min; the POC wants ~half a minute.
   */
  transferGain: 3.5,
} as const;

export const ANVIL = {
  faceK: 293,
  /** Contact conductance across the underside (doc 07 §4.1). */
  hContact: 1400,
  /** Fraction of the side surface resting on the face; the rest sees air. */
  contactFraction: 0.25,
} as const;

/** Cold-water slack tub, three boiling regimes (doc 07 §4.1, doc 04 §2.2). */
export const WATER = {
  bathK: 293,
  boilK: 373,
  leidenfrostK: 860,
  hFilm: 1800,
  hNucleate: 14500,
  hConvective: 650,
  /** Regime boundaries are blended over ± this many K. */
  blendK: 40,
  /** Game-feel multiplier on quench heat transfer (1 = doc values). */
  transferGain: 1,
  /** boil01 target = 1 − exp(−steamPower / refW). */
  boilRefW: 6000,
  boilRiseTauS: 0.15,
  boilDecayTauS: 0.8,
} as const;

export const INTEGRATION = {
  /** Largest substep·rate allowed for a node (explicit stability margin). */
  maxRateStep: 0.5,
  maxSubsteps: 2000,
} as const;

export const SCALE = {
  /** A fresh bar carries a little hot-rolled mill scale. */
  fresh01: 0.2,
  /** Growth starts here and reaches full rate at fullRateK. */
  startK: 900,
  fullRateK: 1473,
  /** Fractional growth per second at fullRateK in air. */
  ratePerS: 0.12,
  /** Hearth oxidising factor = base + perFlow·flow (the tuyere blast scales hard). */
  hearthBase: 0.6,
  hearthPerFlow: 0.8,
  /** Fraction knocked off by a blow = base + perStrain·strain, capped. */
  flakeBase: 0.3,
  flakePerStrain: 8,
  flakeMax: 0.9,
} as const;

export const BURN = {
  /** Damage per second per kelvin above the burn point. 30 K over burns through in ~17 s. */
  perKelvinPerS: 0.002,
} as const;

export const WORK = {
  /** Fraction of blow energy that becomes heat in the struck stations (doc 07 §4.1). */
  plasticEta: 0.85,
  /** Work hardening per unit strain for a blow just below the plastic floor… */
  hardeningPerStrain: 4,
  /** …rising to (1 + coldBoost)× this at and below `coldK`. */
  coldBoost: 1,
  coldK: 600,
  /** Hot blows relieve hardening: wh *= exp(−reliefPerStrain·strain·hotness). */
  reliefPerStrain: 25,
  /** Hotness ramps from 0 at the plastic floor to 1 this many K above it. */
  reliefRampK: 250,
  /** Recrystallisation while simply held hot: wh decays with this time constant above recrystallizeK. */
  recrystallizeK: 1000,
  recoveryTauS: 4,
  /** Crack growth starts once work hardening exceeds this… */
  crackHardeningThreshold: 0.6,
  /** …and per unit strain at full hardening, or for each blow below faint red. */
  crackPerStrain: 4,
} as const;
