/**
 * Two-shell (surface + core) heat solver for the billet.
 *
 * Every flux is written as a conductance G toward some temperature (a neighbour node or the medium):
 * radiation in secant form σε(T² + Te²)(T + Te)·A, boiling as h(T)·A. Each substep then moves a node
 * exponentially toward the G-weighted mean of what it sees. That update is a convex combination of
 * existing temperatures, so it cannot overshoot or produce NaN however stiff a node gets; the
 * adaptive substep count (rate·h ≤ INTEGRATION.maxRateStep) keeps it accurate as well.
 */
import { TEMP_K } from '../contracts/constants';
import type { Medium } from '../contracts/sim';
import type { BarState } from './bar';
import { bedContactH, type HearthState } from './hearth';
import { clampK, conductivity, emissivity, specificHeat } from './steel';
import { AIR, ANVIL, HEARTH, INTEGRATION, OIL, PLATE, SHELLS, STEEL, STEFAN_BOLTZMANN, WATER } from './tuning';

export interface ThermalEnvironment {
  medium: Medium;
  /** Fraction of each station inside the medium (the rest is in air). */
  coverage: Float64Array;
  airSpeed: number;
  hearth: HearthState;
  /** Multiplier on heat from the coals into the bar (the time-scale setting; HEARTH.transferGain by default). */
  heatGain: number;
  /** Temper plate temperature (K). */
  plateK: number;
  /** How much faster the room's air cools a bar than a closed room's. */
  draught: number;
}

export interface ThermalScratch {
  bedW: number;
  /** Power into the oil from surface above its flash point (W): what makes it flare. */
  flareW: number;
  sNum: Float64Array;
  sDen: Float64Array;
  cNum: Float64Array;
  cDen: Float64Array;
}

export function createScratch(n: number): ThermalScratch {
  return { bedW: 0, flareW: 0, sNum: new Float64Array(n), sDen: new Float64Array(n), cNum: new Float64Array(n), cDen: new Float64Array(n) };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Quench oil heat-transfer coefficient: vapour blanket, boiling and convection. */
export function oilH(surfaceK: number): number {
  const b = OIL.blendK;
  const vapour = smoothstep(OIL.vapourK - b, OIL.vapourK + b, surfaceK);
  const boiling = smoothstep(OIL.boilK - b / 2, OIL.boilK + b / 2, surfaceK);
  const hot = OIL.hBoiling + (OIL.hVapour - OIL.hBoiling) * vapour;
  return OIL.hConvective + (hot - OIL.hConvective) * boiling;
}

/** Water heat-transfer coefficient across film, nucleate and convective regimes (before gain). */
export function waterH(surfaceK: number): number {
  const b = WATER.blendK;
  const film = smoothstep(WATER.leidenfrostK - b, WATER.leidenfrostK + b, surfaceK);
  const boiling = smoothstep(WATER.boilK - b / 2, WATER.boilK + b / 2, surfaceK);
  const hot = WATER.hNucleate + (WATER.hFilm - WATER.hNucleate) * film;
  return WATER.hConvective + (hot - WATER.hConvective) * boiling;
}

function radiationG(eps: number, t: number, te: number): number {
  return STEFAN_BOLTZMANN * eps * (t * t + te * te) * (t + te);
}

/** Bar emissivity combined with the glowing bed's (two grey surfaces). */
function bedEmissivity(barEps: number): number {
  return 1 / (1 / barEps + 1 / HEARTH.bedEmissivity - 1);
}

/**
 * Adds the boundary conductance of station i's surface to sNum/sDen and returns the steam power
 * (W) it puts into boiling water. With `worstCase`, boiling uses its peak h (for the stability bound).
 */
function addBoundary(bar: BarState, env: ThermalEnvironment, i: number, s: ThermalScratch, worstCase: boolean): number {
  const g = bar.geometry;
  const ts = bar.surfaceK[i]!;
  const eps = emissivity(bar.scale01[i]!);
  const side = g.perimeter[i]! * g.ds[i]!;
  const end = i === 0 || i === g.n - 1 ? g.area[i]! : 0;
  const total = side + end;
  const w = env.coverage[i]!;
  let medArea = 0;
  let steam = 0;
  let num = 0;
  let den = 0;

  if (w > 0) {
    switch (env.medium) {
      case 'hearth': {
        const tb = env.hearth.bedK;
        medArea = w * total;
        const G = env.heatGain * (bedContactH(env.hearth) + radiationG(bedEmissivity(eps), ts, tb)) * medArea;
        s.bedW += G * (tb - ts);
        num += G * tb;
        den += G;
        break;
      }
      case 'anvil': {
        medArea = w * side * ANVIL.contactFraction;
        const G = ANVIL.hContact * medArea;
        num += G * ANVIL.faceK;
        den += G;
        break;
      }
      case 'water': {
        medArea = w * total;
        const h = worstCase ? Math.max(WATER.hNucleate, WATER.hFilm, WATER.hConvective) : waterH(ts);
        const G = WATER.transferGain * h * medArea;
        num += G * WATER.bathK;
        den += G;
        if (ts > WATER.boilK) steam = G * (ts - WATER.bathK);
        break;
      }
      case 'oil': {
        medArea = w * total;
        const h = worstCase ? Math.max(OIL.hVapour, OIL.hBoiling, OIL.hConvective) : oilH(ts);
        const G = h * medArea;
        num += G * OIL.bathK;
        den += G;
        if (!worstCase && ts > OIL.flashK) s.flareW += G * (ts - OIL.bathK);
        break;
      }
      case 'plate': {
        medArea = w * side * PLATE.contactFraction;
        const G = PLATE.hContact * medArea;
        num += G * env.plateK;
        den += G;
        break;
      }
      case 'air':
        break;
    }
  }

  const airArea = total - medArea;
  if (airArea > 0) {
    const ta = TEMP_K.ambient;
    const hAir = AIR.hBase + AIR.hPerSqrtSpeed * Math.sqrt(env.airSpeed + AIR.draftSpeed);
    // The room's gain is on the whole loss. A hot bar loses most of its heat by its glow, and the wind alone would hardly show.
    const G = (hAir + radiationG(eps, worstCase ? Math.max(ts, 1600) : ts, ta)) * env.draught * airArea;
    num += G * ta;
    den += G;
  }
  s.sNum[i] = s.sNum[i]! + num;
  s.sDen[i] = s.sDen[i]! + den;
  return steam;
}

/** Fills the scratch with every conductance for the current temperatures; returns steam power (W). */
function gatherConductances(bar: BarState, env: ThermalEnvironment, s: ThermalScratch, worstCase: boolean): number {
  const g = bar.geometry;
  const n = g.n;
  const fS = SHELLS.surfaceMassFraction;
  const ts = bar.surfaceK;
  const tc = bar.coreK;
  s.bedW = 0;
  s.flareW = 0;
  s.sNum.fill(0);
  s.sDen.fill(0);
  s.cNum.fill(0);
  s.cDen.fill(0);
  let steam = 0;

  for (let i = 0; i < n; i++) {
    steam += addBoundary(bar, env, i, s, worstCase);

    // Surface ↔ core.
    const kSC = worstCase ? STEEL.kMax : conductivity(0.5 * (ts[i]! + tc[i]!), bar.carbonPct);
    const gSC = (kSC * g.perimeter[i]! * g.ds[i]!) / g.coreDistance[i]!;
    s.sNum[i] = s.sNum[i]! + gSC * tc[i]!;
    s.sDen[i] = s.sDen[i]! + gSC;
    s.cNum[i] = s.cNum[i]! + gSC * ts[i]!;
    s.cDen[i] = s.cDen[i]! + gSC;

    if (i + 1 < n) {
      // Axial: G = k·A/Δs per shell, half-slab resistances in series (not the doc's /Δs²).
      const j = i + 1;
      const halfI = 0.5 * g.ds[i]!;
      const halfJ = 0.5 * g.ds[j]!;
      const kS = worstCase ? STEEL.kMax : conductivity(0.5 * (ts[i]! + ts[j]!), bar.carbonPct);
      const kC = worstCase ? STEEL.kMax : conductivity(0.5 * (tc[i]! + tc[j]!), bar.carbonPct);
      const gS = kS / (halfI / (fS * g.area[i]!) + halfJ / (fS * g.area[j]!));
      const gC = kC / (halfI / ((1 - fS) * g.area[i]!) + halfJ / ((1 - fS) * g.area[j]!));
      s.sNum[i] = s.sNum[i]! + gS * ts[j]!;
      s.sDen[i] = s.sDen[i]! + gS;
      s.sNum[j] = s.sNum[j]! + gS * ts[i]!;
      s.sDen[j] = s.sDen[j]! + gS;
      s.cNum[i] = s.cNum[i]! + gC * tc[j]!;
      s.cDen[i] = s.cDen[i]! + gC;
      s.cNum[j] = s.cNum[j]! + gC * tc[i]!;
      s.cDen[j] = s.cDen[j]! + gC;
    }
  }
  return steam;
}

/** Number of substeps that keeps every node's rate·h within the stability margin. */
function substepsFor(bar: BarState, env: ThermalEnvironment, s: ThermalScratch, dt: number): number {
  gatherConductances(bar, env, s, true);
  const g = bar.geometry;
  const fS = SHELLS.surfaceMassFraction;
  let maxRate = 0;
  for (let i = 0; i < g.n; i++) {
    const c = g.mass[i]! * specificHeat(293); // the smallest cp
    maxRate = Math.max(maxRate, s.sDen[i]! / (fS * c), s.cDen[i]! / ((1 - fS) * c));
  }
  const steps = Math.ceil((dt * maxRate) / INTEGRATION.maxRateStep);
  return Math.min(INTEGRATION.maxSubsteps, Math.max(1, Number.isFinite(steps) ? steps : INTEGRATION.maxSubsteps));
}

/** Advances the bar's temperatures by dt. Returns the mean steam power into the water (W). */
export function stepThermal(bar: BarState, env: ThermalEnvironment, s: ThermalScratch, dt: number): number {
  const steps = substepsFor(bar, env, s, dt);
  const h = dt / steps;
  const g = bar.geometry;
  const fS = SHELLS.surfaceMassFraction;
  let bedEnergy = 0;
  let steamEnergy = 0;
  let flareEnergy = 0;
  for (let k = 0; k < steps; k++) {
    steamEnergy += gatherConductances(bar, env, s, false) * h;
    bedEnergy += s.bedW * h;
    flareEnergy += s.flareW * h;
    for (let i = 0; i < g.n; i++) {
      const ts = bar.surfaceK[i]!;
      const tc = bar.coreK[i]!;
      const sDen = s.sDen[i]!;
      const cDen = s.cDen[i]!;
      if (sDen > 0) {
        const eq = s.sNum[i]! / sDen;
        bar.surfaceK[i] = clampK(eq + (ts - eq) * Math.exp((-h * sDen) / (fS * g.mass[i]! * specificHeat(ts))));
      }
      if (cDen > 0) {
        const eq = s.cNum[i]! / cDen;
        bar.coreK[i] = clampK(eq + (tc - eq) * Math.exp((-h * cDen) / ((1 - fS) * g.mass[i]! * specificHeat(tc))));
      }
    }
  }
  s.bedW = bedEnergy / dt;
  s.flareW = flareEnergy / dt;
  return steamEnergy / dt;
}

/** Adds heat (J) to the surface shell of station i only, as friction does. */
export function addSurfaceHeat(bar: BarState, i: number, joules: number): void {
  if (!(joules > 0) || !Number.isFinite(joules)) return;
  const cS = SHELLS.surfaceMassFraction * bar.geometry.mass[i]! * specificHeat(bar.surfaceK[i]!);
  bar.surfaceK[i] = clampK(bar.surfaceK[i]! + joules / cS);
}

/** Adds heat (J) to station i, split between the shells so both rise by the same amount. */
export function addStationHeat(bar: BarState, i: number, joules: number): void {
  if (!(joules > 0)) return;
  const m = bar.geometry.mass[i]!;
  const fS = SHELLS.surfaceMassFraction;
  const cS = fS * m * specificHeat(bar.surfaceK[i]!);
  const cC = (1 - fS) * m * specificHeat(bar.coreK[i]!);
  const dT = joules / (cS + cC);
  bar.surfaceK[i] = clampK(bar.surfaceK[i]! + dT);
  bar.coreK[i] = clampK(bar.coreK[i]! + dT);
}
