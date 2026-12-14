/** Tunable constants for billet deformation. Pure data; no behaviour lives here. */
import type { HammerKind } from '../contracts/billet';

/**
 * Temperature-dependent flow stress, docs/07 §3.2, extended by strike v2 phase A (docs/17 §3):
 *   σ = σ0 · (1 + carbonGain·C·carbonFade(T)) · (1 + hardeningGain·wh)
 *         · exp(−decay·(1 + carbonSteepening·max(0, C − carbonRefPct))·t01(T)) · (ε̇/ε̇ref)^m(T)
 */
export const FLOW = {
  /**
   * Flow stress at `refK` before the carbon term (Pa). 320 MPa before phase A; raised to 340 so mild steel, whose
   * carbon term now fades with heat, stays within 6.3 % of the old curve from 850 to 1500 K (+0.9 % at 1200 K).
   */
  sigma0Pa: 340e6,
  /** Fractional flow-stress increase per carbon percent, at full strength (cool steel; see `carbonFade*`). */
  carbonGainPerPct: 0.9,
  /**
   * Carbon strengthens cool steel and barely matters in hot austenite: the carbon gain is multiplied by a fade that
   * is 1 up to `carbonFadeFromK` and falls in a straight line to `carbonFadeHot` at `carbonFadeToK` (docs/17 §3).
   */
  carbonFadeFromK: 1000,
  carbonFadeToK: 1450,
  carbonFadeHot: 0.25,
  /**
   * Carbon steepens the curve: the decay grows by this much per carbon percent above `carbonRefPct` (activation
   * energy rising with carbon). docs/17 prototyped 0.3, which left high-carbon steel far too soft at a yellow heat
   * (5.2 against mild 8.7 MPa at 1400 K). Tuned so high-carbon (0.8 %) and mild (0.2 %) cross at 1350 K
   * (tests/flow.test.ts): high-carbon 1.33 times mild at 1000 K, 0.95 times at 1400 K.
   */
  carbonSteepening: 0.0916,
  /** The carbon the steepening is measured from: mild steel, so mild's curve keeps today's decay. */
  carbonRefPct: 0.2,
  hardeningGain: 0.45,
  refK: 650,
  spanK: 850,
  decay: 4.2,
  maxT01: 1.15,
  /** Share of the core temperature in the effective deformation temperature (rest is surface). */
  coreWeight: 0.35,
  /**
   * Strain-rate sensitivity m(T): `rateMCold` up to `rateColdK`, rising in a straight line to `rateMHot` at
   * `rateHotK` and level above. The hot value is about 1/n for dislocation climb (n ≈ 5); cool steel barely cares.
   */
  rateMCold: 0.02,
  rateMHot: 0.17,
  rateColdK: 850,
  rateHotK: 1250,
  /** The rate ratio is clamped to this range, so a vanishing section or a creeping bend stays finite. */
  rateRatioMin: 1e-3,
  rateRatioMax: 1e3,
} as const;

export const STRIKE = {
  /**
   * Share of blow energy that becomes plastic work in the bar (rest goes to anvil, rebound, sound). 0.5 before
   * phase A; 0.625 since, because the friction hill (`frictionHill`) makes stock under the face take 1.25 times the
   * pressure, so a face blow on 24 mm stock moves what it did.
   */
  efficiency: 0.625,
  /**
   * The same share for a set-down bend (bend.ts). A bend has no friction hill to pay, so it keeps the old 0.5: a
   * set-down costs what it did.
   */
  bendEfficiency: 0.5,
  /**
   * A set-down bends at this share of the reference strain rate: a hinge turns slower than a blow squeezes, so a
   * set-down is slightly easier in hot steel (×0.79 at 1250 K and up, ×0.90 at 1000 K, ×0.97 at 850 K).
   */
  bendRateShare: 0.25,
  /**
   * The hammer's head (kg), for its speed at impact, v = √(2E/m), and so the strain rate v/h. Only ratios of rates
   * reach the flow law, so it sets no level; 1.5 kg is a strong one-handed hammer (docs/17 §2.2).
   */
  hammerMassKg: 1.5,
  /**
   * Largest log strain a single blow may apply to one station. 0.25 before phase A, which capped a heavy face blow
   * from 1400 K and a peen blow from 1200 K, so a hotter bar moved no more (docs/17 §2.1).
   */
  maxStrain: 0.35,
  /**
   * The thinnest a hammer finishes cleanly (m): what a guide may ask of a blow (`reachableTarget`) and the thickness a
   * set-down weighs as left to forge (bend.ts). Since strike v2 phase C it is no longer a floor under the blow: the
   * friction hill makes each blow below it do less, a narrow die parts the web (`PART`), and `PART.floorM` keeps the
   * geometry valid.
   */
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
}

/** The fixed shares of a blow with no `StrikeInput.die` (the M1 strike); a blow with a die uses `DIES`. */
export const HAMMERS: Record<HammerKind, HammerProfile> = {
  face: { elongation: 0.5, hornElongation: 0.2 },
  peen: { elongation: 0.8, hornElongation: 0.4 },
};

/** An upper die: the hammer's face, or its peen turned across or along the bar. */
export interface DieProfile {
  /** The contact patch's length along the bar (m). */
  alongM: number;
  /** Its width across the bar (m); a bar narrower than this is covered across its whole width. */
  acrossM: number;
  /** Gaussian footprint sigma along the bar (m): where along the bar the blow's strain falls. */
  footprintSigmaM: number;
}

/**
 * Strike v2 (docs/17 §3, §5.1): the dies' contact patches. The patch's shorter side is the `c` of the friction hill,
 * and its aspect sets the spread share (`dies.ts`). The face is a 38 mm round face that bites about 30 mm along a
 * bar; the peen is a 32 mm edge that bites about 10 mm across it. Turned along the bar the same edge bites 32 mm
 * along and 10 mm across, so it spreads, and its strain falls over a face-length footprint.
 */
export const DIES = {
  face: { alongM: 0.03, acrossM: 0.038, footprintSigmaM: 0.011 },
  peenAcross: { alongM: 0.01, acrossM: 0.032, footprintSigmaM: 0.0045 },
  /** The peen turned a quarter (`StrikeDie.yawRad` π/2): its strain falls over a face-length footprint. */
  peenAlong: { alongM: 0.032, acrossM: 0.01, footprintSigmaM: 0.0115 },
} as const satisfies Record<string, DieProfile>;

/**
 * Strike v2 phase B (docs/17 §5.1): the share of a blow's strain that spreads the bar sideways, from the contact
 * patch's aspect r = along / across: S = clamp(c0 + c1·r + c2·r², min, max), r capped at `maxRatio`. Metal flows
 * toward the nearest free surface, so a patch long along the bar sends it across. The form is Tomlinson and
 * Stringer's spread coefficient for flat-tool forging (quoted from memory in docs/17); the coefficients are tuning.
 * On 24 mm stock: face 0.51, peen across 0.28, peen along 0.74.
 */
export const SPREAD = { c0: 0.14, c1: 0.36, c2: -0.054, maxRatio: 3.3, min: 0.1, max: 0.9 } as const;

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
  /**
   * Strike v2 phase B: how wide across the bar the horn bears on it (m). A bar along the horn rests on a strip of its
   * crown, so the horn is a lower die narrow across, and the contact patch is no wider than this: the bar spreads
   * (F7) by the same rule as the peen along the bar. About the strip a round horn of a few centimetres' radius
   * flattens into hot steel.
   */
  hornAcrossM: 0.01,
} as const;

/**
 * Strike v2 phase C (docs/17 §4.2): crack damage, a normalised Cockcroft–Latham sum. Per station and blow
 *   ΔD = e · τ / ε_f
 * e the blow's compressive strain, τ the share of it that appears as tension at a free surface, ε_f the strain to
 * failure under full tension. A station parts by fracture at D = 1 (`PART`).
 *
 * Tension:   τ = tau0 + (1 − a)·clamp((b/h − aspectFrom) / aspectSpan) + a·clamp(1 − A / A_neighbour)
 * and a set-down's hinge adds `bendShare` × its angle, as strain in full tension, to the station it turns at.
 *
 * Ductility: ε_f = [cold(C)·blue(T) + (hot(C) − cold(C))·w²] · (1 − hardeningLoss·wh) · (1 − burn)²
 *                   / (1 + grainLoss·(grain − 1)) · (1 − martensiteLoss·martensite)
 * hot(C) = hotBase − hotPerPct·C, cold(C) = max(coldMin, coldBase − coldPerPct·C),
 * w = clamp((T − (forgeFloorK(C) − rampK)) / rampK), blue(T) = blueFactor from blueFromK to blueToK, else 1.
 */
export const FRACTURE = {
  /** Tension in well-supported compression. */
  tau0: 0.05,
  /** A section wider than this many times its thickness starts to crack at its free edges as it spreads… */
  aspectFrom: 4,
  /** …in full by this much wider again. */
  aspectSpan: 12,
  /**
   * A set-down hinge's tensile strain on its outer fibre, per radian it turns: half the angle, a hinge about as long
   * as the bar is thick (docs/17 §4.2, §6 M3).
   */
  bendShare: 0.5,
  /** Ductility above the working floor: hotBase − hotPerPct · carbon. Mild 5.5, high-carbon 4.0. */
  hotBase: 6,
  hotPerPct: 2.5,
  /** Ductility well below it: max(coldMin, coldBase − coldPerPct · carbon). Mild 0.98, high-carbon 0.32. */
  coldBase: 1.2,
  coldPerPct: 1.1,
  coldMin: 0.08,
  /**
   * Ductility falls from hot to cold over this many kelvin below the steel's working floor (`forgeFloorK`: mild
   * 850 K, high-carbon 1000 K), as the square of the way up (docs/16 Decisions 3).
   */
  rampK: 150,
  /** Blue brittleness: cold ductility times `blueFactor` from `blueFromK` to `blueToK`. */
  blueFromK: 480,
  blueToK: 720,
  blueFactor: 0.6,
  /** Work hardening, coarse grain and martensite eat ductility. */
  hardeningLoss: 0.6,
  grainLoss: 0.25,
  martensiteLoss: 0.95,
  /** Ductility never goes below this, so a burnt-through station still divides by a number. */
  minDuctility: 1e-3,
} as const;

/**
 * Strike v2 phase C (docs/17 §4.3–4.4): where a blow parts the bar, and the floor that keeps the geometry valid.
 */
export const PART = {
  /** A die whose contact is no longer than this on its short side cuts: the peen either way, a hardy (m). */
  narrowDieM: 0.012,
  /** Under such a die a station driven thinner than this along the blow is through: it parts (m). */
  throughM: 0.0012,
  /** Crack damage at which a station fractures. */
  fractureAt: 1,
  /**
   * No section may become thinner than this in any direction (m): a numerical floor, not a limit a player meets
   * (the bench tools stop at 0.45 mm in `cut.ts`). Replaces the 3 mm no-op floor of M1.
   */
  floorM: 0.0005,
} as const;

export const MESH = {
  /** Adjacent side faces diverging less than this are smoothed across; more is a hard crease. */
  creaseAngleDeg: 14,
} as const;
