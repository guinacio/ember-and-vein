/** Deterministic heat, hearth and damage simulation. Pure TypeScript: no DOM, no timers. */
import type { BilletGeometrySummary } from '../contracts/billet';
import { SIM, TEMP_K } from '../contracts/constants';
import type { Placement, SimCommand, SimCore, SimRestore, SimSnapshot } from '../contracts/sim';
import { createBar, type BarState } from './bar';
import { anyBurning, applyStrikeDamage, stepDamage } from './damage';
import { buildGeometry, coverage } from './geometry';
import { createHearth, setAirflow, stepHearth, type HearthState } from './hearth';
import { annealedHardnessHRC, clamp01, clampK } from './steel';
import { addSurfaceHeat, createScratch, stepThermal, type ThermalScratch } from './thermal';
import { HEARTH, WATER } from './tuning';

const AT_REST: Placement = { medium: 'air', from01: 0, to01: 1, airSpeed: 0 };

function sanitizePlacement(p: Placement): Placement {
  const medium = p.medium === 'hearth' || p.medium === 'anvil' || p.medium === 'water' ? p.medium : 'air';
  const airSpeed = Number.isFinite(p.airSpeed) && p.airSpeed > 0 ? Math.min(p.airSpeed, 50) : 0;
  return { medium, from01: p.from01, to01: p.to01, airSpeed };
}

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
  boil01 = 0;
  private placement: Placement = AT_REST;
  private readonly coverage = new Float64Array(this.bar.n);
  private readonly scratch: ThermalScratch = createScratch(this.bar.n);

  constructor() {
    this.refreshCoverage();
  }

  handle(command: SimCommand): void {
    this.handled++;
    switch (command.type) {
      case 'reset':
        this.bar = createBar(command.geometry, command.carbonPct);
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
        this.bar.geometry = geometry;
        this.generation++;
        this.refreshCoverage();
        break;
      }
      case 'strike':
        this.strike(command.strain, command.energyJ, command.geometry);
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
    }
  }

  /** Resume a saved bar and hearth. Bad arrays leave that field at a fresh bar's value. */
  private restore(state: SimRestore): void {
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
    const hearth = state.hearth;
    this.hearth.lit = hearth?.lit === true;
    this.hearth.fire01 = this.hearth.lit && Number.isFinite(hearth.fire01) ? clamp01(hearth.fire01) : 0;
    this.hearth.bedK = this.hearth.lit && Number.isFinite(hearth.bedK) ? clampK(hearth.bedK) : TEMP_K.ambient;
    this.boil01 = 0;
    this.generation++;
    this.refreshCoverage();
  }

  step(): void {
    const dt = SIM.dt;
    stepHearth(this.hearth, dt);
    const env = {
      medium: this.placement.medium,
      coverage: this.coverage,
      airSpeed: this.placement.airSpeed,
      hearth: this.hearth,
    };
    const steamW = stepThermal(this.bar, env, this.scratch, dt);
    this.hearth.bedK -= this.scratch.bedW * dt / HEARTH.capacityJPerK;
    stepDamage(this.bar, this.placement.medium, this.coverage, this.hearth.flow01, dt);

    const target = steamW > 0 ? 1 - Math.exp(-steamW / WATER.boilRefW) : 0;
    const tau = target > this.boil01 ? WATER.boilRiseTauS : WATER.boilDecayTauS;
    this.boil01 = target + (this.boil01 - target) * Math.exp(-dt / tau);
    if (this.boil01 < 1e-3) this.boil01 = 0;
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
      hardnessHRC: new Float32Array(b.n).fill(annealedHardnessHRC(b.carbonPct)),
      bedK: this.hearth.bedK,
      lit: this.hearth.lit,
      fire01: this.hearth.fire01,
      boil01: this.boil01,
      burning: anyBurning(b),
    };
  }

  private strike(strain: Float32Array, energyJ: number, summary: BilletGeometrySummary): void {
    // Station mass is conserved, so temperatures carry over to the new geometry unchanged.
    const geometry = buildGeometry(summary);
    if (geometry) {
      this.bar.geometry = geometry;
      this.refreshCoverage();
    }
    applyStrikeDamage(this.bar, strain, energyJ);
  }

  private refreshCoverage(): void {
    const p = this.placement;
    coverage(this.bar.geometry, p.from01, p.to01, this.coverage);
  }
}

export function createSimCore(): SimCore {
  return new SimEngine();
}
