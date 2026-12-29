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
  /** Bed relaxation: it rises faster than it falls. A banked bed keeps its heat between heats (docs/15 F5). */
  riseTauS: 6,
  fallTauS: 120,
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
  /**
   * Contact conductance across the underside (doc 07 §4.1). Halved from 1400 (docs/15 F4): the anvil was 78 % of the
   * heat a held bar lost, which left 14 s above cherry for fresh stock and 5 s for a 4 mm tip. The plate keeps 1400.
   */
  hContact: 700,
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
  /**
   * Strike v2 phase C: crack damage below this is incubation, which anneals out with `recoveryTauS` above
   * `recrystallizeK`; from here up it shows and never falls (docs/17 §4.2; `game/breaking.ts` CRACK_SEEN).
   */
  crackSeen: 0.3,
  /** The old cold-crack law, for a strike without the forge's `crackDelta`: growth starts once work hardening exceeds this… */
  crackHardeningThreshold: 0.6,
  /** …and per unit strain at full hardening, or for each blow below faint red. */
  crackPerStrain: 4,
} as const;

/** Quench oil pot: three regimes like water, oil values (docs/13 §1.11). */
export const OIL = {
  /** Warm oil quenches more evenly; the pot sits at 60 °C. */
  bathK: 333,
  /** Below this surface temperature the oil only convects. */
  boilK: 600,
  /**
   * Above this a vapour blanket insulates the surface. Replay fix O1 (docs/16): the blanket breaks at Ac1 (it held
   * down to 870 K, beside the C-curve nose at 820 K), so a thin blade crosses the nose near the critical rate and a
   * 3.6 mm high-carbon blade reaches 62 HRC, 6 mm about 59. The lower boiling h keeps 24 mm stock shallow-hardening
   * (about 44 HRC), and the higher convective h shortens the wait for Ms.
   */
  vapourK: 1000,
  hVapour: 650,
  hBoiling: 2300,
  hConvective: 450,
  blendK: 40,
  /** Oil flashes into flame where the surface is above this. */
  flashK: 600,
  /** flare01 target = 1 − exp(−flarePower / refW). */
  flareRefW: 4000,
  flareRiseTauS: 0.1,
  flareDecayTauS: 0.8,
} as const;

/** Temper plate at the hearth edge (docs/13 §1.11). */
export const PLATE = {
  /** The plate settles at ambient + gain·(bed − ambient). */
  gain: 0.38,
  tauS: 90,
  /** Contact with the bar, as on the anvil. */
  hContact: 1400,
  contactFraction: 0.25,
} as const;

/** Phase model of plain carbon steel (docs/13 §1). Temperatures in K, times in s, hardness in HV. */
export const METALLURGY = {
  ac1K: 1000,
  /** Ac3 = max(Ac1, ac3BaseK − ac3PerSqrtC·√C) (Andrews 1965, carbon term). */
  ac3BaseK: 1183,
  ac3PerSqrtC: 203,
  /** Ms = msBaseK − msPerC·C: fit to 1020 (~450 °C) and 1080 (~220 °C). */
  msBaseK: 800,
  msPerC: 380,
  /** Austenite forms with τ = tauGammaS·exp(−(T − Ac1)/tauGammaFallK). */
  tauGammaS: 2,
  tauGammaFallK: 60,
  /** Ferrite reforms in the intercritical range with this time constant. */
  tauFerriteS: 8,
  /** C-curve: t_start = t_nose·exp(((T − noseK)/widthK)²), t_finish = 10·t_start. */
  noseK: 820,
  noseWidthK: 90,
  /**
   * t_nose = noseLowS + (noseHighS − noseLowS)·clamp((C − 0.2)/0.6). 0.45 s at 0.8 % C puts eutectoid steel's
   * constant-rate cooling at ~1 % martensite at 35 K/s, ~40 % at 70 K/s and ~80 % at 140 K/s (eutectoid CCT; docs/04 §7.4).
   */
  noseLowS: 0.15,
  noseHighS: 0.45,
  /** JMAK through (q = 1, 1 %) and (q = 10, 99 %). */
  jmakK: 0.01005,
  jmakN: 2.66,
  /** Pearlite fineness s = clamp((coarseK − T)/(coarseK − noseK)): coarsest at the eutectoid (Ac1). */
  coarseK: 1000,
  /** Koistinen–Marburger. */
  kmAlpha: 0.011,
  /** Hardness (HV) of each constituent: base + perC·C (+ perC2·C²). */
  hvCoarse: [103, 109],
  hvFine: [117, 380],
  hvBainite: [213, 433],
  hvMartensite: [220, 1500, -780],
  /** Carbon above this does not raise martensite hardness further (the quadratic's peak). */
  martensiteMaxC: 0.83,
  hvAustenite: 250,
  /** Hollomon–Jaffe constant with t in seconds (20 with hours). */
  hjC: 16.44,
  /** Below this, tempering is too slow to track. */
  temperMinK: 330,
  /**
   * Fraction of martensite's hardness above coarse pearlite left after tempering to P, fitted at 0.8 % C (all of it
   * tempered martensite: the austenite a quench keeps breaks down and softens with the rest) so 1 h tempers at
   * 200/300/400/500/600 °C give 62.5/56/50/44/36 HRC, as 1095-class steel does (docs/13 §1.7). The 650/700 °C
   * points keep any heat short of a long spheroidizing soak above normalized hardness; the tail runs to annealed.
   */
  temperCurve: [
    [8199, 1], [9458, 0.779], [11458, 0.582], [13457, 0.442], [15457, 0.335], [17456, 0.225], [18456, 0.165],
    [19456, 0.151], [21000, 0.07], [23000, 0],
  ] as readonly (readonly [number, number])[],
  /** Softening scales with carbon: low-carbon lath martensite keeps more of its hardness. w = clamp(C/temperFullC)^½. */
  temperFullC: 0.8,
  /**
   * Round 6 F10: austenite kept through the quench breaks down as the steel tempers, from just before the first
   * straw and all of it by full golden straw. In life that second stage of tempering ends nearer blue (1 h at 300 °C);
   * it comes sooner here, so a bar tempered to any colour a smith stops at is done hardening.
   */
  keptBreaksFromP: 8200,
  keptGoneP: 9100,
  /** oxide01 = clamp((P − oxideStartP)/oxideSpanP). */
  oxideStartP: 8000,
  oxideSpanP: 4500,
  /** Grain relaxes upward to 1 + grainSpan·clamp((T − grainK)/grainRangeK) with τ = grainTauS. */
  grainK: 1220,
  grainRangeK: 260,
  grainSpan: 3.5,
  grainTauS: 20,
  grainMin: 0.8,
  /** A cycle ends when austenite falls below cycleEnd after peaking above cycleStart. */
  cycleStart: 0.9,
  cycleEnd: 0.02,
  /** Tick subdivision while the surface moves fast. */
  subStepK: 10,
  maxSubSteps: 12,
  /** Quench cracks: d(crack) = ΔM·crackK·max(0, r − crackRateK)/crackRateRef·carbonF·grainF. */
  crackK: 0.45,
  crackRateK: 80,
  crackRateRef: 400,
  crackCarbonFrom: 0.25,
  crackCarbonSpan: 0.55,
  crackGrainSlope: 0.8,
  /** Real damage: existing cracks grow by ΔM·crack·crackGrowth·rate factor. */
  crackGrowth: 2,
  /** Warp: d(warp) = ΔM·plunge·flatness; edge-first plunges keep this share. */
  warpEdge: 0.08,
} as const;
