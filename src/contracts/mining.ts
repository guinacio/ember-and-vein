/**
 * The seam between the digging rules (R, `src/game/mining`) and the hands that use them (M, `src/core/mine`).
 *
 * A rule is pure: this frame's intent and the last state in, the next state and what to do out. The controller reads
 * the mouse, finds what the reticle rests on, sends the commands, and draws the tool where the rule says it is.
 *
 * Frozen for the base game (docs/19).
 */
import type { Prompt } from './presentation';
import type { PlaneKind, RockCommand, RockEvent, Vec3 } from './rock';
import type { ToolEdge } from './tool';

export type MiningTool = 'pick' | 'sledge' | 'hammer' | 'drill' | 'wedge' | 'bar';

/** What the reticle rests on, within reach. */
export interface RockHit {
  /** Where the core has it, on the true face of the block. */
  at: Vec3;
  /** Where the eye sees it, on the rock as it is drawn (`RockChunk.rest`). Left out where that is the same. */
  seen?: Vec3;
  /** Of the face, pointing out of the rock. */
  normal: Vec3;
  /** From the eye to where it is seen. */
  dir: Vec3;
  distanceM: number;
  /** A key of the layer table. */
  layer: string;
  plane: PlaneKind;
  ore01: number;
  wet01: number;
  on: { is: 'rock' } | { is: 'body'; body: number; massKg: number } | { is: 'hole'; hole: number; wedged: boolean } | { is: 'crack' }
    | { is: 'prop'; prop: number };
}

export interface MiningIntent {
  dtS: number;
  /** Left button: held now, and let go this frame. */
  work: boolean;
  workReleased: boolean;
  /** Right button. */
  lean: boolean;
  /** Wheel notches this frame. */
  wheel: number;
  /** Shift: slower and finer. */
  fine: boolean;
  tool: { is: MiningTool; edge: ToolEdge } | null;
  /** Water in the flask, for the drill. */
  wet: boolean;
  hit: RockHit | null;
}

/** Where to draw the tool. `at`, `dir` place its working end; null leaves it in the hand. */
export interface ToolPose {
  tool: MiningTool;
  /** 0 at rest, 1 fully drawn back; 0 again as it lands. */
  windup01: number;
  at: Vec3 | null;
  dir: Vec3 | null;
  rollRad: number;
}

export interface MiningStep<S> {
  state: S;
  /** In order. */
  commands: RockCommand[];
  prompt: Prompt;
  /** Said once, like a station's `remark`. */
  remark?: { text: string; key: string };
  /** Hold-to-swing arc for the HUD, or null. */
  charge01: number | null;
  pose: ToolPose | null;
  /** The bar needs both feet on the ground: the player stands still. */
  rooted: boolean;
}

/** `src/game/mining/index.ts` exports `mining` of this type. `S` is private to the rules. */
export interface MiningRules<S = unknown> {
  start(): S;
  step(state: S, intent: MiningIntent): MiningStep<S>;
  /** Lets the rules follow what their commands did: the hole's id, a jam, a split. */
  heard(state: S, event: RockEvent): S;
  /** Focus was lost or the tool put away: nothing half-done may fire later. */
  release(state: S): S;
  /** The caption for an event the player can hear, or null: "Hollow behind". */
  caption(event: RockEvent): string | null;
}
