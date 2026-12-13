/** Main thread <-> simulation worker protocol. */
import type { BilletGeometrySummary } from './billet';

/** `oil` (quench pot) and `plate` (temper plate) are reserved for M5; until then the worker treats them as air. */
export type Medium = 'air' | 'hearth' | 'anvil' | 'water' | 'oil' | 'plate';

/** Where the billet is. Stations in [from01, to01] touch `medium`; the rest are in air. */
export interface Placement {
  medium: Medium;
  from01: number;
  to01: number;
  /** Speed of air past the bar (m/s), e.g. walking speed. */
  airSpeed: number;
}

export type SimCommand =
  /** A fresh bar at ambient temperature. Does not touch the hearth. */
  | { type: 'reset'; geometry: BilletGeometrySummary; carbonPct: number }
  | { type: 'ignite' }
  /** Bellows delivery. 0 = still, ~0.7 = good steady rhythm, > 1 = over-pumping. */
  | { type: 'airflow'; flow01: number }
  | { type: 'placement'; placement: Placement }
  | { type: 'cut'; geometry: BilletGeometrySummary; source: Uint8Array }
  | { type: 'strike'; strain: Float32Array; energyJ: number; geometry: BilletGeometrySummary }
  /**
   * Heat from friction (grindstone, file), in joules per station, put into the surface shell only. Length
   * BILLET.stations; a command of another length is ignored, and so are non-finite or negative entries.
   */
  | { type: 'friction'; heatJ: Float32Array }
  /** Replace the bar and hearth with saved state. Starts a new generation, like `reset`. */
  | { type: 'restore'; state: SimRestore };

/** Everything the worker needs to resume a saved session. Per-station arrays have length BILLET.stations. */
export interface SimRestore {
  geometry: BilletGeometrySummary;
  carbonPct: number;
  bar: {
    surfaceK: Float32Array;
    coreK: Float32Array;
    scale01: Float32Array;
    workHardening: Float32Array;
    crack: Float32Array;
    burn: Float32Array;
  };
  hearth: { lit: boolean; fire01: number; bedK: number };
}

/** What the worker accepts: a SimCommand, or a clock control that the SimCore never sees. */
export type WorkerMessage = SimCommand | { type: 'pause'; paused: boolean };

/** Per-station arrays have length BILLET.stations. Every snapshot owns fresh copies. */
export interface SimSnapshot {
  tick: number;
  /** Resets and cuts applied so far. Old snapshots can have different station indices. */
  generation: number;
  /**
   * SimCommands handled so far (clock controls are not counted). The client compares it with the number it has
   * sent, so a save never pairs a struck shape with heat from before the blow.
   */
  handled: number;
  surfaceK: Float32Array;
  coreK: Float32Array;
  /** Mill scale cover, 0..1. */
  scale01: Float32Array;
  workHardening: Float32Array;
  /** Cold-work crack damage, 0..1. */
  crack: Float32Array;
  /** Overheating damage, 0..1, irreversible. */
  burn: Float32Array;
  /**
   * Hardness per station on the Rockwell C scale. Values below 20 extend the scale downward for soft steel.
   * Until M5 this is the annealed hardness for the bar's carbon; M5 computes it from the phases.
   */
  hardnessHRC: Float32Array;
  /** Coal bed temperature. */
  bedK: number;
  /** The kindling has been lit (the fire may still be building or dying). */
  lit: boolean;
  /** Fire presence, 0 = cold ash, 1 = established fire. */
  fire01: number;
  /** Boiling intensity while quenching, 0..1. */
  boil01: number;
  /** Some station is above its burn point right now. */
  burning: boolean;
}

export interface SimCore {
  handle(command: SimCommand): void;
  /** Advance exactly one SIM.dt tick. */
  step(): void;
  snapshot(): SimSnapshot;
}
