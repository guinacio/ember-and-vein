/** Deterministic heat, hearth, damage and steel-phase simulation. Pure TypeScript: no DOM, no timers. */
import type { BilletGeometrySummary } from '../contracts/billet';
import { SIM, TEMP_K } from '../contracts/constants';
import type { Placement, SimCommand, SimCore, SimRestore, SimSettings, SimSnapshot, SteelPhases } from '../contracts/sim';
import { createBar, type BarState } from './bar';
import { anyBurning, applyStrikeDamage, stepDamage } from './damage';
import { buildGeometry, coverage } from './geometry';
import { createHearth, setAirflow, stepHearth, usableCurve, type HearthState } from './hearth';
import {
  createPhases, hvCoarse, hvToHrc, magneticFraction, oxideFromP, PHASE_FIELDS, restHours, restLeft, stationHV, stepPhases, type PhaseField,
  type PhaseState,
} from './phases';
import { clamp01, clampK } from './steel';
import { addSurfaceHeat, createScratch, stepThermal, type ThermalScratch } from './thermal';
import { HEARTH, OIL, PLATE, WATER } from './tuning';

const AT_REST: Placement = { medium: 'air', from01: 0, to01: 1, airSpeed: 0 };
const MEDIA = new Set<Placement['medium']>(['air', 'hearth', 'anvil', 'water', 'oil', 'plate']);

function sanitizePlacement(p: Placement): Placement {
  const medium = MEDIA.has(p.medium) ? p.medium : 'air';
  const airSpeed = Number.isFinite(p.airSpeed) && p.airSpeed > 0 ? Math.min(p.airSpeed, 50) : 0;
  return { medium, from01: p.from01, to01: p.to01, airSpeed, plunge: p.plunge === 'flat' ? 'flat' : 'edge' };
}

/** First-order filter used for the boil and flare levels. */
function follow(level: number, target: number, riseTauS: number, decayTauS: number, dt: number): number {
  const tau = target > level ? riseTauS : decayTauS;
  const next = target + (level - target) * Math.exp(-dt / tau);
  return next < 1e-3 ? 0 : next;
}

const toFloat32 = (values: Float64Array) => Float32Array.from(values);

const nonNegative = (x: number) => Math.max(0, x);
/** How each restored phase value is brought back into range. */
const RESTORE_CLAMP: Record<PhaseField, (x: number) => number> = {
  austenite: clamp01,
  martensite: clamp01,
  softHV: nonNegative,
  temperP: nonNegative,
  filmP: nonNegative,
  incubation: nonNegative,
  msLowK: clampK,
  peakAustenite: clamp01,
  grain: (x) => Math.min(4.5, Math.max(0.8, x)),
  normalized: (x) => Math.max(0, Math.round(x)),
  warp: clamp01,
};

/**
 * What a Journey's bar is restored from. `phosphorusHV` is the hardness phosphorus gives its iron (`forge/chemistry.ts`):
 * the contract's `SimRestore` has carbon only, so it rides along until that has a place for it.
 */
export type IronRestore = SimRestore & { phosphorusHV?: number };

/**
 * The engine behind the SimCore contract. Exported for tests that need to inspect or seed state;
 * the app should use `createSimCore()`.
 */
export class SimEngine implements SimCore {
  tick = 0;
  private generation = 0;
  private handled = 0;
  bar: BarState = createBar();
  readonly hearth: HearthState = createHearth();
  phases: PhaseState = createPhases(this.bar.n, this.bar.carbonPct);
  boil01 = 0;
  flare01 = 0;
  plateK: number = TEMP_K.ambient;
  readonly settings: SimSettings = { heatGain: HEARTH.transferGain, realDamage: false };
  /** Base game: how much faster this room's air cools a bar (`draught`). 1 in Free forge. */
  private draught = 1;
  private phosphorusHV = 0;
  private placement: Placement = AT_REST;
  private readonly coverage = new Float64Array(this.bar.n);
  private readonly scratch: ThermalScratch = createScratch(this.bar.n);
  private readonly prevSurfaceK = new Float64Array(this.bar.n);

  constructor() {
    this.refreshCoverage();
  }

  handle(command: SimCommand): void {
    this.handled++;
    switch (command.type) {
      case 'reset':
        this.bar = createBar(command.geometry, command.carbonPct);
        this.phases = createPhases(this.bar.n, this.bar.carbonPct);
        this.phosphorusHV = 0;
        this.generation++;
        this.refreshCoverage();
        break;
      case 'ignite':
        this.hearth.lit = true;
        break;
      case 'airflow':
        setAirflow(this.hearth, command.flow01);
        break;
      case 'placement':
        this.placement = sanitizePlacement(command.placement);
        this.refreshCoverage();
        break;
      case 'cut': {
        const geometry = buildGeometry(command.geometry);
        const { source } = command;
        if (!geometry || source.length !== this.bar.n || source.some(i => i >= this.bar.n)) break;
        // A cut changes mass, but the surviving material keeps its own history.
        for (const key of ['surfaceK','coreK','scale01','workHardening','crack','burn'] as const) {
          const previous = this.bar[key];
          this.bar[key] = Float64Array.from(source, i => previous[i]);
        }
        for (const key of PHASE_FIELDS) {
          const previous = this.phases[key];
          this.phases[key] = Float64Array.from(source, i => previous[i]);
        }
        this.bar.geometry = geometry;
        this.generation++;
        this.refreshCoverage();
        break;
      }
      case 'strike':
        this.strike(command.strain, command.energyJ, command.geometry, command.crackDelta);
        break;
      case 'friction': {
        const { heatJ } = command;
        if (!(heatJ instanceof Float32Array) || heatJ.length !== this.bar.n) break;
        for (let i = 0; i < this.bar.n; i++) addSurfaceHeat(this.bar, i, heatJ[i]!);
        break;
      }
      case 'restore':
        this.restore(command.state);
        break;
      case 'settings': {
        const gain = command.heatGain;
        this.settings.heatGain = Number.isFinite(gain) ? Math.min(5, Math.max(0.5, gain)) : HEARTH.transferGain;
        this.settings.realDamage = command.realDamage === true;
        break;
      }
      case 'hearth':
        this.hearth.curve = usableCurve(command.curve) ?? this.hearth.curve;
        break;
      case 'draught':
        if (Number.isFinite(command.gain) && command.gain > 0) this.draught = command.gain;
        break;
      case 'rest':
        this.rest(command.hours);
        break;
    }
  }

  /**
   * Hours of the day pass at once (docs/06 §5): the bar lies cooling wherever it is, the plate cools, and nobody is at the
   * bellows, so a lit fire sinks to its embers under the ash.
   */
  private rest(hours: number): void {
    if (!(hours > 0) || !Number.isFinite(hours)) return;
    restHours(this.phases, this.bar, this.prevSurfaceK, hours);
    const left = restLeft(hours);
    this.hearth.flow01 = 0;
    const embersK = this.hearth.lit ? this.hearth.curve.embersK : TEMP_K.ambient;
    this.hearth.bedK = embersK + (this.hearth.bedK - embersK) * left;
    this.plateK = TEMP_K.ambient + (this.plateK - TEMP_K.ambient) * left;
    this.boil01 = 0;
    this.flare01 = 0;
  }

  /** Resume a saved bar and hearth. Bad arrays leave that field at a fresh bar's value. */
  private restore(state: IronRestore): void {
    const bar = createBar(state.geometry, state.carbonPct);
    const fit = (values: Float32Array | undefined, clampTo: (x: number) => number, out: Float64Array) => {
      if (!(values instanceof Float32Array) || values.length !== bar.n) return;
      for (let i = 0; i < bar.n; i++) if (Number.isFinite(values[i]!)) out[i] = clampTo(values[i]!);
    };
    const saved = state.bar ?? ({} as Partial<SimRestore['bar']>);
    fit(saved.surfaceK, clampK, bar.surfaceK);
    fit(saved.coreK, clampK, bar.coreK);
    fit(saved.scale01, clamp01, bar.scale01);
    fit(saved.workHardening, clamp01, bar.workHardening);
    fit(saved.crack, clamp01, bar.crack);
    fit(saved.burn, clamp01, bar.burn);
    this.bar = bar;
    this.phases = createPhases(bar.n, bar.carbonPct);
    const phases = state.phases ?? ({} as Partial<SteelPhases>);
    for (const key of PHASE_FIELDS) fit(phases[key], RESTORE_CLAMP[key], this.phases[key]);
    for (let i = 0; i < bar.n; i++) {
      // Fractions must leave room for each other; anything odd falls back to the fresh value.
      const p = this.phases;
      p.martensite[i] = Math.min(p.martensite[i]!, 1 - p.austenite[i]!);
      if (!(p.softHV[i]! > 0)) p.softHV[i] = hvCoarse(bar.carbonPct);
    }
    const hearth = state.hearth;
    this.hearth.lit = hearth?.lit === true;
    this.hearth.fire01 = this.hearth.lit && Number.isFinite(hearth.fire01) ? clamp01(hearth.fire01) : 0;
    this.hearth.bedK = this.hearth.lit && Number.isFinite(hearth.bedK) ? clampK(hearth.bedK) : TEMP_K.ambient;
    this.plateK = this.hearth.lit && Number.isFinite(hearth?.plateK) ? clampK(hearth.plateK!) : TEMP_K.ambient;
    this.boil01 = 0;
    this.flare01 = 0;
    const { phosphorusHV } = state;
    this.phosphorusHV = phosphorusHV !== undefined && phosphorusHV > 0 && Number.isFinite(phosphorusHV) ? phosphorusHV : 0;
    this.generation++;
    this.refreshCoverage();
  }

  step(): void {
    const dt = SIM.dt;
    stepHearth(this.hearth, dt);
    const plateTarget = TEMP_K.ambient + PLATE.gain * (this.hearth.bedK - TEMP_K.ambient);
    this.plateK = plateTarget + (this.plateK - plateTarget) * Math.exp(-dt / PLATE.tauS);
    const env = {
      medium: this.placement.medium,
      coverage: this.coverage,
      airSpeed: this.placement.airSpeed,
      hearth: this.hearth,
      heatGain: this.settings.heatGain,
      plateK: this.plateK,
      draught: this.draught,
    };
    this.prevSurfaceK.set(this.bar.surfaceK);
    const steamW = stepThermal(this.bar, env, this.scratch, dt);
    this.hearth.bedK -= this.scratch.bedW * dt / HEARTH.capacityJPerK;
    stepDamage(this.bar, this.placement.medium, this.coverage, this.hearth.flow01, dt, this.hearth.curve.rawAir);
    const quenching = this.placement.medium === 'water' || this.placement.medium === 'oil';
    stepPhases(this.phases, this.bar, this.prevSurfaceK, {
      submerged: quenching ? this.coverage : null,
      flatPlunge: quenching && this.placement.plunge === 'flat',
      realDamage: this.settings.realDamage,
    }, dt);

    const boil = steamW > 0 ? 1 - Math.exp(-steamW / WATER.boilRefW) : 0;
    this.boil01 = follow(this.boil01, boil, WATER.boilRiseTauS, WATER.boilDecayTauS, dt);
    const flareW = this.scratch.flareW;
    const flare = flareW > 0 ? 1 - Math.exp(-flareW / OIL.flareRefW) : 0;
    this.flare01 = follow(this.flare01, flare, OIL.flareRiseTauS, OIL.flareDecayTauS, dt);
    this.tick++;
  }

  snapshot(): SimSnapshot {
    const b = this.bar;
    return {
      tick: this.tick,
      generation: this.generation,
      handled: this.handled,
      surfaceK: Float32Array.from(b.surfaceK),
      coreK: Float32Array.from(b.coreK),
      scale01: Float32Array.from(b.scale01),
      workHardening: Float32Array.from(b.workHardening),
      crack: Float32Array.from(b.crack),
      burn: Float32Array.from(b.burn),
      hardnessHRC: this.hardness(),
      phases: this.phaseSnapshot(),
      oxide01: Float32Array.from(this.phases.filmP, oxideFromP),
      magnetic01: Float32Array.from(this.phases.austenite, (a, i) => magneticFraction(a, b.surfaceK[i]!)),
      plateK: this.plateK,
      flare01: this.flare01,
      bedK: this.hearth.bedK,
      lit: this.hearth.lit,
      fire01: this.hearth.fire01,
      boil01: this.boil01,
      burning: anyBurning(b),
    };
  }

  private hardness(): Float32Array {
    const out = new Float32Array(this.bar.n);
    for (let i = 0; i < this.bar.n; i++) out[i] = hvToHrc(stationHV(this.phases, i, this.bar.carbonPct, this.phosphorusHV));
    return out;
  }

  private phaseSnapshot(): SteelPhases {
    const p = this.phases;
    return {
      austenite: toFloat32(p.austenite), martensite: toFloat32(p.martensite), softHV: toFloat32(p.softHV),
      temperP: toFloat32(p.temperP), filmP: toFloat32(p.filmP), incubation: toFloat32(p.incubation), msLowK: toFloat32(p.msLowK),
      peakAustenite: toFloat32(p.peakAustenite), grain: toFloat32(p.grain), normalized: toFloat32(p.normalized),
      warp: toFloat32(p.warp),
    };
  }

  private strike(strain: Float32Array, energyJ: number, summary: BilletGeometrySummary, crackDelta?: Float32Array): void {
    // Station mass is conserved, so temperatures carry over to the new geometry unchanged.
    const geometry = buildGeometry(summary);
    if (geometry) {
      this.bar.geometry = geometry;
      this.refreshCoverage();
    }
    applyStrikeDamage(this.bar, strain, energyJ, crackDelta instanceof Float32Array ? crackDelta : undefined);
  }

  private refreshCoverage(): void {
    const p = this.placement;
    coverage(this.bar.geometry, p.from01, p.to01, this.coverage);
  }
}

export function createSimCore(): SimCore {
  return new SimEngine();
}
