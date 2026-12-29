/**
 * What passes between the smelting core and the main thread (docs/04, docs/07 §6). The core's whole state is plain data,
 * so a snapshot carries all of it: the main thread reads the signs from it (`signs.ts`) and saves it as it is.
 */
import type { Composition, OreMake } from '../contracts/item';

export const SMELT = {
  /** Fixed steps, as in the other cores. */
  dt: 0.05,
  /** Slow jobs go by ticks of ten seconds of the day, so any way of cutting up the hours ends the same. */
  ticksPerHour: 360,
} as const;
export const TICK_H = 1 / SMELT.ticksPerHour;

/** A crack in a clamp's cover, let by the shrinking wood. */
export interface ClampCrack {
  /** Where round the clamp (rad), and how high up its side, 0..1. */
  angleRad: number;
  up01: number;
  open: boolean;
  ageH: number;
}
export interface Clamp {
  phase: 'laid' | 'burning' | 'shut';
  waterKg: number;
  /** Dry wood not yet turned. */
  woodKg: number;
  charKg: number;
  /** Hours since it was lit, since the last wood turned, and since the vents were closed. */
  litH: number;
  doneH: number;
  shutH: number;
  cracks: ClampCrack[];
}

export interface Pit {
  /** `dryInH`: raw brick is damp inside for so many hours yet. */
  load: { stuff: string; massKg: number; ore?: OreMake; dryInH?: number } | null;
  /** Wood lying on it, and all that was laid on since it was filled. */
  woodKg: number;
  woodLaidKg: number;
  lit: boolean;
  tempK: number;
  /** Ore: water driven off, sulphur leaving, and lumps run together. */
  waterKg: number;
  roast01: number;
  fused01: number;
  /** Sulphur leaving now, 0..1: the haze. */
  haze01: number;
  steam01: number;
  /** Lime and brick: how far they are burnt, and what burst. */
  burnt01: number;
  burst01: number;
}

/** What sinks through the shaft: kilograms in each cell, the tuyere's first. */
export interface ShaftCells {
  coal: number[];
  /** Iron still bound in ore, and iron set free, as iron. */
  oxide: number[];
  iron: number[];
  silica: number[];
  lime: number[];
  s: number[];
  p: number[];
  /** Iron weighted with how fast its lumps give up their oxygen. */
  eager: number[];
  /** Ore as charged, and the charcoal charged along with it: their ratio decides the carbon. */
  ore: number[];
  mate: number[];
  /** Dust that chokes the blast. */
  dust: number[];
}
export interface Slag {
  kg: number;
  /** Of it: iron, silica, sulphur and phosphorus, and the limestone that went into it. */
  fe: number;
  silica: number;
  lime: number;
  s: number;
  p: number;
}
/** Why slag will not run: the hearth is too cold for it, or there is too much lime in it. Null: it runs. */
export type Stiff = 'cold' | 'lime' | null;
export interface Shaft {
  lit: boolean;
  breast: 'closed' | 'open';
  /** Water in the clay: 1 new, 0 dry. */
  wet01: number;
  cracked01: number;
  tempK: number[];
  cells: ShaftCells;
  slag: Slag;
  /** Iron that hangs together in the hearth, what it has taken up, and the slag in its pores (kg). */
  bloom: { fe: number; c: number; s: number; p: number; dense: number; slag: Slag };
  /** Iron that ran and is lost. */
  castFe: number;
  /** Iron that has come down so far, and of it what came down into a good hearth. */
  metFe: number;
  goodFe: number;
  blow01: number;
  /** Charcoal thrown in since the last ore. */
  coalSinceOre: number;
  ore: { stuff: string; kg: number } | null;
  tapped: boolean;
}

export interface BoxBar {
  id: number;
  thicknessM: number;
  c: number;
  p: number;
  burn01: number;
}
export interface Box {
  bars: BoxBar[];
  coalKg: number;
  /** Seams of the lid pressed shut with clay, of four. */
  seams: number;
  lit: boolean;
  tempK: number;
  /** The hottest its coals have made it. As cold as the air: it has not burnt. */
  hottestK: number;
  chimneyM: number;
}

export interface SmeltState {
  /** Time of the day owed to the slow jobs, short of a tick (ticks). */
  owed: number;
  smelts: number;
  clamps: Record<string, Clamp>;
  pits: Record<string, Pit>;
  shafts: Record<string, Shaft>;
  boxes: Record<string, Box>;
}

export type SmeltCommand =
  /** Hours of the day passed. `resting`: nobody was at the bellows, and the shaft lived through them too. */
  | { type: 'advance'; hours: number; resting: boolean }
  | { type: 'lightClamp' | 'closeVents' | 'openClamp' | 'lightPit' | 'emptyPit' | 'lightShaft' | 'tap' | 'breakOpen' | 'mendShaft' | 'sealBox' | 'openBox'; unit: string }
  | { type: 'patchClamp'; unit: string; crack: number }
  | { type: 'loadPit'; unit: string; stuff: string; massKg: number; ore?: OreMake; dryInH?: number }
  | { type: 'feedPit'; unit: string; massKg: number }
  /** A scoop into the throat: charcoal, limestone or ore. */
  | { type: 'charge'; unit: string; stuff: string; massKg: number; ore?: OreMake }
  | { type: 'blow'; unit: string; flow01: number }
  | { type: 'loadBox'; unit: string; bar: { id: number; thicknessM: number; c: number; p: number } }
  | { type: 'fuelBox'; unit: string; massKg: number }
  | { type: 'lightBox'; unit: string; chimneyM: number };

export type SmeltEvent =
  | { type: 'clampOpened'; unit: string; charcoalKg: number; brandsKg: number; when: 'early' | 'right' | 'late' }
  | { type: 'pitEmptied'; unit: string; out: NonNullable<Pit['load']>[]; roasted: { stuff: string; stopped: 'haze' | 'clear' | 'fused' } | null; burst: boolean }
  | { type: 'shaftCracked'; unit: string }
  | { type: 'tapped'; unit: string; massKg: number; tempK: number; stiff: Stiff }
  | {
    type: 'brokenOpen'; unit: string; smelt: number; ore: string; tapped: boolean; burn: 'cold' | 'good' | 'castLumps';
    /** Null: nothing in there holds together. */
    bloom: { massKg: number; iron: Composition; solid01: number; tempK: number } | null;
    slagKg: number; charcoalKg: number; limestoneKg: number;
  }
  | { type: 'boxOpened'; unit: string; bars: BoxBar[]; sealed: boolean; hottestK: number; charcoalKg: number };

export interface SmeltSnapshot {
  /** Commands handled so far. */
  handled: number;
  state: SmeltState;
}

export interface SmeltCore {
  handle(command: SmeltCommand): void;
  /** One step of what goes by real seconds. False: nothing there is hot, and nothing changed. */
  step(): boolean;
  events(): SmeltEvent[];
  snapshot(): SmeltSnapshot;
}

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** 0 at `from`, 1 at `to`, straight between. */
export const ramp = (x: number, from: number, to: number): number => clamp01((x - from) / (to - from));
export const AMBIENT_K = 293;
