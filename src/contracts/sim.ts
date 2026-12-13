/** Main thread <-> simulation worker protocol. */
import type { BilletGeometrySummary } from './billet';

export type Medium = 'air' | 'hearth' | 'anvil' | 'water';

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
  | { type: 'strike'; strain: Float32Array; energyJ: number; geometry: BilletGeometrySummary };

/** What the worker accepts: a SimCommand, or a clock control that the SimCore never sees. */
export type WorkerMessage = SimCommand | { type: 'pause'; paused: boolean };

/** Per-station arrays have length BILLET.stations. Every snapshot owns fresh copies. */
export interface SimSnapshot {
  tick: number;
  /** Resets and cuts applied so far. Old snapshots can have different station indices. */
  generation: number;
  surfaceK: Float32Array;
  coreK: Float32Array;
  /** Mill scale cover, 0..1. */
  scale01: Float32Array;
  workHardening: Float32Array;
  /** Cold-work crack damage, 0..1. */
  crack: Float32Array;
  /** Overheating damage, 0..1, irreversible. */
  burn: Float32Array;
  /** Coal bed temperature. */
  bedK: number;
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
