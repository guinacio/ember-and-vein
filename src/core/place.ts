/**
 * What a place owes the frame loop (`engine.ts`), and what the loop lends every place (docs/07 §2.1 and §3).
 *
 * A place is a scene with its own rules: the smithy, later the mine. The loop owns time, input, presence, the HUD,
 * sound, the camera and drawing, and runs one place at a time. The loop calls nothing on a place but the methods below.
 *
 * A frame runs in this order:
 *   1. The loop: time, whether the player is in the world, its own keys (F2 quality, which it says through `remark`,
 *      F3 debug and K, every key of `Place.at`), and what the player learnt from the last prompt (`teacher.ts`).
 *   2. `step`: the place's keys, input, rules and their effects.
 *   3. `presence`, only on a frame where the player came or went. It sits between the two halves, so a half-done act is
 *      dropped after this frame's rules ran and before anything is shown or saved.
 *   4. `update`: everything that follows from `step`, up to the sound and the HUD.
 *   5. The loop: `debugText` while F3 is on, drawing `scene`, and the end of the input frame.
 *   6. The loop, when `go` was called: `presence(false)` and `leave` on the old place, then `enter` and `presence(true)`
 *      on the new one, whose first `step` is the next frame's. The two `presence` calls come only while the player is in
 *      the world.
 *
 * Between frames a hidden tab calls `presence(false)`, and a closing page `flush`.
 */
import type * as THREE from 'three';
import type { PlaceId, Stance } from '../contracts/place';
import type { AudioApi, Hud, Prompt } from '../contracts/presentation';
import type { GraphicsQuality } from '../contracts/world';
import type { CameraRig } from './cameraRig';
import type { Input } from './input';
import type { Settings } from './settings';

/** What the loop lends every place. Built once, before any place, and the same for all of them. */
export interface Host {
  readonly input: Input;
  /** All of it but the prompt, which goes through `prompt`. */
  readonly hud: Omit<Hud, 'setPrompt'>;
  readonly audio: AudioApi;
  readonly settings: Settings;
  readonly cameraRig: CameraRig;
  /** Where the player stands and looks, in the current place's scene. One shared object, written only by that place. */
  readonly player: Stance;
  /** For the draw counts in the readouts. Places draw with it only while they load, to have their shaders made. */
  readonly renderer: THREE.WebGLRenderer;
  /** Seconds of play since the page loaded, this frame included. */
  timeS(): number;
  /** Frames a second, smoothed. */
  fps(): number;
  quality(): GraphicsQuality;
  /**
   * Take the player to `place`, standing `at`, once this frame has been drawn. The last call in a frame wins. Throws
   * when the game has no such place.
   */
  go(place: PlaceId, at: Stance): void;
  /** What can be done now, every frame. The player is shown as much of it as they have use for. */
  prompt(prompt: Prompt): void;
  /** A line of words, through the place the player is in (`Place.remark`). */
  remark(text: string): void;
}

/** What the loop knows of this frame. `step` and `update` get the same one. */
export interface PlaceFrame {
  /** Seconds since the last frame, at most 0.05; 0 on the first. */
  readonly dtS: number;
  readonly timeS: number;
  /** False while the player is out of the world (the title card is up): read no input. */
  readonly active: boolean;
  /** F3: the developer readout is up. */
  readonly showDebug: boolean;
}

export interface Place {
  readonly id: PlaceId;
  /** Drawn after `update`, through the host's camera. */
  readonly scene: THREE.Scene;
  /** The first half of a frame: the keys of this place, input, rules and their effects. */
  step(frame: PlaceFrame): void;
  /** The second half, after `presence`: bellows, camera, pose, heat, world, sound and HUD. */
  update(frame: PlaceFrame): void;
  /**
   * The player came into the world or left it, in a frame between `step` and `update`, or between frames when the tab
   * was hidden. Leaving stops the place's clocks, drops anything half-done and saves. A place starts, and is entered,
   * with the player out.
   */
  presence(active: boolean): void;
  /** Where the player is, for the list of its keys: a station, or the work in hand. */
  at(): string;
  /** The loop has something to say. A place that keeps track of what the remark line shows hears it here. */
  remark(text: string): void;
  /** This is the current place from now on, and the player stands `at`. Before its first `step`. */
  enter(at: Stance): void;
  /** Another place takes over: silence the lasting sounds and clear what this one put in the HUD. */
  leave(): void;
  /** The F3 text, asked for after `update` while it is up. Null: nothing to show. */
  debugText(): string | null;
  /** What `__ev.state()` says of this place, beside `place`. Tooling asks between frames. */
  state(): Record<string, unknown>;
  /** The page is closing: save now. Only the current place is asked, since `Host.player` stands in it. */
  flush(): void;
}
