/** Inspect controller: the mouse turns the piece in a close view; I or E returns to roam. */
import { inspectStart, stepInspect, type InspectState } from '../../game/stations/inspect';
import type { createBilletRig } from '../billetRig';
import type { Hands } from './hands';
import type { StationController } from './station';

export interface InspectDeps {
  billet: ReturnType<typeof createBilletRig>;
  hands: Hands;
}

const STILL = { effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } };

export function createInspect({ billet, hands }: InspectDeps): StationController {
  let state: InspectState = { roll: 0 };
  let inspecting = false;

  return {
    id: 'inspect',
    enter(frame) {
      state = inspectStart(frame.piece.status.finished, hands.state.rollRad);
      inspecting = true;
    },
    exit() {
      inspecting = false;
    },
    // Nothing here can fire later, and the close view stays up while the window is unfocused.
    release() {},
    step(frame) {
      if (!frame.active) return { ...STILL, effects: [] };
      const { dx, dy } = frame.input.look();
      const out = stepInspect(state, { leave: frame.input.pressed('KeyI') || frame.input.pressed('KeyE'), dx, dy });
      state = out.state;
      return { ...STILL, effects: out.effects };
    },
    pose(frame) {
      const { status } = frame.piece;
      billet.place(frame.location, frame.camera, hands.state.rollRad, status.finished, state.roll, status.decorativeGrip);
      return null;
    },
    hud: (frame) => ({
      prompt: frame.active ? 'Mouse — rotate   ·   I or E — return' : null,
      reticle: 'hidden',
      charge01: null,
      anvil: null,
    }),
    reset() {
      inspecting = false;
    },
    debugState: () => ({ inspecting }),
  };
}
