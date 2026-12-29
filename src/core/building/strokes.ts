/** Work done by strokes of the hand: hold the left button to draw back, let go to do it (docs/05 §5.2). */
import type { FocusView } from '../cameraRig';
import type { Activity, AreaFrame, AreaHost } from '../areas/area';

/** A stroke is ready after this long (s); a shorter press is a slip and does nothing. */
const READY_S = 0.32;

export interface Strokes {
  id: string;
  view?: FocusView | null;
  /** What the next stroke does: "set the corner stones". */
  act(): string;
  /** Beside the prompt: "wheel — planks instead". */
  more?(): string | null;
  /** One stroke lands. False: the work is over, or cannot go on. */
  land(): boolean;
  /** Anything else the hands do meanwhile. */
  step?(frame: AreaFrame): void;
  end?(): void;
}

export function strokes(host: AreaHost, work: Strokes): Activity {
  const { input } = host;
  let drawnS = 0;
  return {
    id: work.id, view: work.view ?? null, posesHands: true,
    rooted: () => true,
    begin() {},
    end() {
      drawnS = 0;
      work.end?.();
    },
    release() {
      drawnS = 0;
    },
    step(frame) {
      if (input.pressed('KeyE')) return host.end();
      work.step?.(frame);
      if (input.leftHeld()) {
        drawnS += frame.dtS;
        return;
      }
      const ready = input.leftReleased() && drawnS >= READY_S;
      drawnS = 0;
      if (ready && !work.land()) host.end();
    },
    pose() {
      // What the hands held is laid by while they work.
      const held = host.items.inHands();
      if (held) host.look(held).visible = false;
    },
    hud: () => ({
      prompt: [`Hold left mouse, then let go — ${work.act()}`, work.more?.(), 'E — leave it'].filter(Boolean).join('   ·   '),
      reticle: 'active', charge01: drawnS > 0 ? Math.min(1, drawnS / READY_S) : null,
    }),
  };
}
