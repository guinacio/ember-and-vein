/** Main thread <-> simulation worker protocol. */
import type { BilletGeometrySummary } from './billet';
import type { HearthCurve } from './building';

/** `oil` is the quench oil pot and `plate` the temper plate by the hearth (M5). */
export type Medium = 'air' | 'hearth' | 'anvil' | 'water' | 'oil' | 'plate';

/** Where the billet is. Stations in [from01, to01] touch `medium`; the rest are in air. */
export interface Placement {
  medium: Medium;
  from01: number;
  to01: number;
  /** Speed of air past the bar (m/s), e.g. walking speed. */
  airSpeed: number;
  /**
   * M5: how the piece went into a quench (`water`, `oil`). `flat` slaps a face onto the surface and records warp;
   * `edge` (the default) plunges tip- or edge-first.
   */
  plunge?: 'edge' | 'flat';
}

/**
 * M5: the steel's structure per station (surface shell), every array of length BILLET.stations. Restored as a
 * whole; docs/13 §1 defines each field.
 */
export interface SteelPhases {
  /** Austenite fraction, 0..1 (hot, or retained after a quench). */
  austenite: Float32Array;
  /** Martensite fraction, 0..1, tempered or not. */
  martensite: Float32Array;
  /** Vickers hardness of the rest (ferrite, pearlite, bainite). */
  softHV: Float32Array;
  /** Hollomon–Jaffe tempering parameter (K, seconds form) reached since the last austenitization. */
  temperP: Float32Array;
  /** The same parameter for the temper oxide film, which only grows out of the quench (in air or on the plate). */
  filmP: Float32Array;
  /** Scheil sum of dt / t_start(T) since the station last left the austenite field. */
  incubation: Float32Array;
  /** Lowest temperature reached below Ms since austenitizing (K). */
  msLowK: Float32Array;
  /** Highest austenite fraction since the last transformation cycle ended, 0..1. */
  peakAustenite: Float32Array;
  /** Prior austenite grain size index: 1 as supplied, up to 4.5 overheated, 0.8 after normalizing. */
  grain: Float32Array;
  /** Normalizing (full austenite to pearlite) cycles completed. */
  normalized: Float32Array;
  /** Warp tendency from flat plunges, 0..1 (1 is about 12 degrees of bend). */
  warp: Float32Array;
}

/** M5: worker settings, from the player's `GameSettings`. */
export interface SimSettings {
  /** Multiplier on heat from the coals into the bar: 3.5 (workshop pace) or 1 (realistic). Clamped to 0.5..5. */
  heatGain: number;
  /** Existing cracks grow when quenched (and the main thread crumbles burnt sections). */
  realDamage: boolean;
}

export type SimCommand =
  /** A fresh bar at ambient temperature. Does not touch the hearth. */
  | { type: 'reset'; geometry: BilletGeometrySummary; carbonPct: number }
  | { type: 'ignite' }
  /** Bellows delivery. 0 = still, ~0.7 = good steady rhythm, > 1 = over-pumping. */
  | { type: 'airflow'; flow01: number }
  | { type: 'placement'; placement: Placement }
  | { type: 'cut'; geometry: BilletGeometrySummary; source: Uint8Array }
  /**
   * A blow landed. Strike v2 phase C: `crackDelta` (length BILLET.stations, from `StrikeResult.damage`) is added to
   * `crack`, clamped to 1, in place of the worker's own cold-crack law; absent, that law applies as before.
   */
  | { type: 'strike'; strain: Float32Array; energyJ: number; geometry: BilletGeometrySummary; crackDelta?: Float32Array }
  /**
   * Heat from friction (grindstone, file), in joules per station, put into the surface shell only. Length
   * BILLET.stations; a command of another length is ignored, and so are non-finite or negative entries.
   */
  | { type: 'friction'; heatJ: Float32Array }
  /** Replace the bar and hearth with saved state. Starts a new generation, like `reset`. */
  | { type: 'restore'; state: SimRestore }
  /** M5: change the worker's settings. Does not start a new generation. */
  | ({ type: 'settings' } & SimSettings)
  /** Base game: the masonry sets the fire's curve. Never sent in Free forge, whose hearth is `FINISHED_HEARTH`. */
  | { type: 'hearth'; curve: HearthCurve }
  /** Base game: how much faster a bar cools in this room's air than in a closed one. Default 1. */
  | { type: 'draught'; gain: number }
  /** Base game: hours of the day pass at once. The bar and plate reach the room's heat, and the fire is banked. */
  | { type: 'rest'; hours: number };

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
  /** M5. Omitted (or malformed) fields start as fresh annealed stock. */
  phases?: SteelPhases;
  /** `plateK` (M5): the temper plate. Omitted means ambient. */
  hearth: { lit: boolean; fire01: number; bedK: number; plateK?: number };
  /** Base game: what phosphorus adds to the hardness of the part no quench hardened (HV). Absent: 0. */
  phosphorusHV?: number;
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
   * Computed from the phases of the surface shell (docs/13 §1.6).
   */
  hardnessHRC: Float32Array;
  /** M5: the steel's structure per station, for saves, readouts and tests. */
  phases: SteelPhases;
  /** M5: temper oxide film per station, 0 = bright … 1 = scaled over (see `BilletView.setTemper`). */
  oxide01: Float32Array;
  /** M5: ferromagnetic fraction per station, 0..1: what the magnet feels. */
  magnetic01: Float32Array;
  /** M5: temper plate temperature (K). */
  plateK: number;
  /** M5: oil flaring as a hot piece enters the oil, 0..1. */
  flare01: number;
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
