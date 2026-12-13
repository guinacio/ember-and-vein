/**
 * The controller half of a station. `contracts/station.ts` describes the split between rules and controllers
 * and lists the shared effects.
 *
 * This is the lead session's draft for M0 (docs/10). The M0 agent may refine it while moving today's code in and
 * reports every change. It is frozen when M0 merges, before the M1, M5 and M6 tracks start.
 *
 * A frame runs in this order (today's `engine.ts` order, kept so behaviour does not change):
 *   1. `step` on the active controller: input, rules, hammer timing. Its effects are applied in order.
 *   2. Station changes asked for by `enter` effects: `exit` on the old controller, then `enter` on the new one.
 *   3. Bellows, placement and the camera, using `StationStep.pumping` and `StationStep.camera`.
 *   4. `present` on the active controller: pose the piece and tools, describe the HUD.
 */
import type * as THREE from 'three';
import type { AnvilReadout } from '../../contracts/presentation';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect, StationId } from '../../contracts/station';
import type { InteractableId } from '../../contracts/world';
import type { PieceLocation, Workpiece } from '../../contracts/workpiece';
import type { Input } from '../input';

/** Facts about this frame that every station may read. Controllers never write to them. */
export interface StationFrame {
  readonly dtS: number;
  readonly timeS: number;
  /** False while the window is unfocused: read no input, and let go of anything half-done. */
  readonly active: boolean;
  readonly input: Input;
  readonly camera: THREE.PerspectiveCamera;
  readonly piece: Readonly<Workpiece>;
  readonly location: PieceLocation;
  /** What the reticle rested on at the end of the previous frame. */
  readonly target: InteractableId | null;
  /** Latest snapshot of the current piece, or null while the worker catches up. */
  readonly snapshot: SimSnapshot | null;
}

/** The first half of a frame: input, rules and effects. */
export interface StationStep {
  /** Applied by the engine in order, before the camera moves. */
  effects: StationEffect[];
  /** The smith's hand is on the bellows lever this frame. */
  pumping: boolean;
  /** Camera framing for this frame. */
  camera: { anvilFocus: boolean; watchHearth: boolean };
}

/** The second half of a frame, after the camera moved: what the HUD shows. */
export interface StationHud {
  prompt: string | null;
  reticle: 'idle' | 'active' | 'hidden';
  /** Hammer wind-up 0..1, or null when not winding up. */
  charge01: number | null;
  anvil: AnvilReadout | null;
}

export interface StationController {
  readonly id: StationId;
  /** Control arrives from `from`. */
  enter(frame: StationFrame, from: StationId): void;
  /** Control leaves. Drop a wind-up, a cut preview or anything else that could fire later. */
  exit(frame: StationFrame): void;
  /** Input and rules. With `frame.active` false, read no input and settle as `exit` would. */
  step(frame: StationFrame): StationStep;
  /** Pose the piece and tools for this frame and describe the HUD. Runs after the camera has moved. */
  present(frame: StationFrame): StationHud;
  /** A different piece replaced the current one (fresh stock or a loaded save). Reset per-piece state. */
  reset(piece: Readonly<Workpiece>): void;
  /** This station's keys in `__ev.state()`. Names and meanings must match today's exactly (docs/10). */
  debugState(): Record<string, unknown>;
}
