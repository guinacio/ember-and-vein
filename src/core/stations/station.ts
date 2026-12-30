/**
 * The controller half of a station. `contracts/station.ts` describes the split between rules and controllers
 * and lists the shared effects.
 *
 * Drafted by the lead session for M0 (docs/10) and refined while moving today's code in. It is frozen when M0
 * merges, before the M1, M5 and M6 tracks start.
 *
 * A frame runs in this order. 1 to 3 are the smithy's `step` and 4 to 7 its `update` (`core/smithy.ts`; the loop's own
 * part of the frame is in `core/place.ts`):
 *   1. Keys that work at every station (Backspace twice for fresh stock). Their effects go through the same applier, so
 *      fresh stock hands control to `roam` before any station reads input.
 *   2. `step` on the active controller: input, rules, hammer timing. Its effects are applied in order.
 *   3. Station changes asked for by `enter` effects: `exit` on the old controller, then `enter` on the new one.
 *      The new controller first steps on the next frame.
 *   4. Bellows, placement and the camera, using `StationStep.pumping`, `walkSpeed` and `camera`.
 *   5. `pose` on the active controller: pose the piece and tools, and say what the reticle rests on.
 *   6. Heat display and narration (the heat warnings: burning, sparks, coarse grain). A piece in the tub or the oil
 *      is watched by roam's `step` (2), which gives the quench's verdict and finishes a worked piece with it.
 *   7. `hud` on the active controller, which sees this frame's target and narration.
 *
 * Focus loss can arrive between frames (a hidden tab gets none), so it calls `release` directly.
 */
import type * as THREE from 'three';
import type { AnvilReadout, HeatReadout, Prompt } from '../../contracts/presentation';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect, StationId } from '../../contracts/station';
import type { InteractableId } from '../../contracts/world';
import type { ToolResult } from '../../forge/hotWork';
import type { Eye, PieceLocation, Workpiece } from '../../contracts/workpiece';
import type { Input } from '../input';

/** Facts about this frame that every station may read. Controllers never write to them. */
export interface StationFrame {
  readonly dtS: number;
  readonly timeS: number;
  /** False while the window is unfocused: read no input. */
  readonly active: boolean;
  readonly input: Input;
  readonly camera: THREE.PerspectiveCamera;
  readonly piece: Readonly<Workpiece>;
  readonly location: PieceLocation;
  /** The kindling has been lit. Game state: set by the `ignite` effect, ahead of the worker. */
  readonly lit: boolean;
  /** What the reticle rests on: last frame's until `pose` runs, then this frame's. */
  readonly target: InteractableId | null;
  /** Latest snapshot of the current piece, or null while the worker catches up. */
  readonly snapshot: SimSnapshot | null;
}

/**
 * A blow through a tool of the anvil (docs/04 §8.4 and §8.5), worked out by the forge. Only a Journey has these, so they
 * are the core's own and not in the shared list of effects.
 */
export interface ToolBlowEffect {
  type: 'toolBlow';
  atM: number;
  energyJ: number;
  energy01: number;
  result: ToolResult;
  eyes?: Eye[];
}
export type CoreEffect = StationEffect | ToolBlowEffect;

/** The first half of a frame: input, rules and effects. */
export interface StationStep {
  /** Applied by the smithy in order, before the camera moves. */
  effects: StationEffect[];
  /** A blow through a tool of the anvil, applied before `effects`. */
  toolBlow?: ToolBlowEffect;
  /** The smith's hand is on the bellows lever this frame. */
  pumping: boolean;
  /** Walking speed this frame (m/s): air past a carried bar. */
  walkSpeed: number;
  /** Camera framing for this frame. */
  camera: {
    anvilFocus: boolean;
    watchHearth: boolean;
    /** Round 6 F3: leaning over the temper plate to read the colours. Only `roam` sets it. */
    overPlate?: boolean;
  };
}

/** The HUD a station describes, after the camera moved and narration ran. */
export interface StationHud {
  prompt: Prompt;
  reticle: 'idle' | 'active' | 'hidden';
  /** Hammer wind-up 0..1, or null when not winding up. */
  charge01: number | null;
  anvil: AnvilReadout | null;
  /** Replay fix H1 (docs/16): the bar's heat at the hearth. Absent or null hides it; only `roam` sets it. */
  heat?: HeatReadout | null;
}

export interface StationController {
  readonly id: StationId;
  /** Control arrives from `from`. */
  enter(frame: StationFrame, from: StationId): void;
  /** Control leaves. Let go of anything half-done, as `release` does. */
  exit(frame: StationFrame): void;
  /** Focus was lost, possibly between frames: drop a wind-up, a cut preview or anything else that could fire later. */
  release(): void;
  /** Input and rules. With `frame.active` false, read no input and return an idle step. */
  step(frame: StationFrame): StationStep;
  /** Pose the piece and tools after the camera moved. Returns what the reticle rests on. */
  pose(frame: StationFrame): InteractableId | null;
  /** Describe the HUD. */
  hud(frame: StationFrame): StationHud;
  /** A different piece replaced the current one (fresh stock or a loaded save). Reset per-piece state. */
  reset(piece: Readonly<Workpiece>): void;
  /**
   * Strike v2 phase C: a break dropped `removedM` off the tang end of the same piece (held by the tip), and `piece` is
   * what is left. Anything this station measures from the tang must move by `removedM`, or it lands on other metal.
   * Optional: a station that keeps nothing measured along the bar leaves it out.
   */
  tangTrimmed?(removedM: number, piece: Readonly<Workpiece>): void;
  /** This station's keys in `__ev.state()`, reported whether or not it is active. Names and meanings match today's. */
  debugState(): Record<string, unknown>;
}
