/** Work done by holding the left button and letting go: a trial at the gate, and a handle on the block. */
import type * as THREE from 'three';
import type { FocusView } from '../cameraRig';
import type { Activity, AreaFrame, AreaHost } from '../areas/area';

/** Holding the button this long gives a full stroke, as at rock (s). */
const WINDUP_S = 0.7;

export interface StrokeWork {
  readonly id: string;
  readonly view: FocusView;
  prompt(): string;
  stroke(power01: number): void;
  /** `E` was pressed. */
  use(): void;
  /** Every frame, with the piece in the hands as it is drawn. */
  pose(look: THREE.Object3D | null, windup01: number, frame: AreaFrame): void;
  /** The player has left the world in the middle of it, just before the game is saved. */
  paused?(): void;
  /** The work is over, or was broken off. */
  ended(): void;
}

export function strokeActivity(host: AreaHost, work: StrokeWork): Activity {
  let heldS: number | null = null;
  const charge01 = () => Math.min(1, (heldS ?? 0) / WINDUP_S);
  /** The look the hands hold. It is given back to the runner when the work ends. */
  let look: THREE.Object3D | null = null;
  return {
    id: work.id, view: work.view, posesHands: true,
    rooted: () => true,
    begin() {},
    end() {
      look?.removeFromParent();
      work.ended();
    },
    release() {
      heldS = null;
      work.paused?.();
    },
    step({ dtS }) {
      const { input } = host;
      if (input.pressed('KeyE')) return work.use();
      if (input.leftPressed()) heldS = 0;
      if (heldS === null) return;
      if (input.leftHeld()) heldS += dtS;
      if (!input.leftReleased()) return;
      const power01 = charge01();
      heldS = null;
      work.stroke(power01);
    },
    pose(frame) {
      const item = host.items.inHands();
      look = item && host.look(item);
      work.pose(look, charge01(), frame);
    },
    hud: () => ({ prompt: work.prompt(), reticle: 'hidden', charge01: heldS === null ? null : charge01() }),
  };
}
