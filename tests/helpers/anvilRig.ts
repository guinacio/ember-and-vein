/**
 * The anvil controller against a stand-in world, billet rig and hammer, with the engine's frame order played: step,
 * its effects through the one applier, pose, then the HUD. Shared by the anvil panel tests.
 */
import { PerspectiveCamera, Quaternion } from 'three';
import type { SimSnapshot } from '../../src/contracts/sim';
import type { StationId } from '../../src/contracts/station';
import { createAnvil } from '../../src/core/stations/anvil';
import { createEffects } from '../../src/core/stations/effects';
import { createHands } from '../../src/core/stations/hands';
import type { StationController, StationFrame, StationHud } from '../../src/core/stations/station';
import { createWorkpieceStore } from '../../src/core/workpiece';
import { stationAt } from '../../src/forge/bench';
import { projectRange } from '../../src/forge/section';
import { HAMMERING } from '../../src/game/hammering';
import { createSimCore } from '../../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../../src/world/layout';

export const DT = 1 / 60;
/** Long enough for the roll to come round and for a whole answer, also where nothing is left to do (s). */
export const READ_S = 2;

/** A rig at `tempK` throughout, with the Spatula guide; `realDamage` is the setting the anvil reads, `tools` a Journey's. */
export function rig(tempK = 1250, opts: { realDamage?: boolean; tools?: boolean } = {}) {
  const store = createWorkpieceStore();
  store.move('anvil');
  store.setGuide('Spatula');
  const snapshot: SimSnapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(tempK);
  snapshot.coreK.fill(tempK);
  const hands = createHands();
  const billet = {
    stationAt: (atM: number) => stationAt(store.piece().shape, atM),
    extent(station: number, rollRad: number, scale = 1) {
      const [low, high] = projectRange(store.piece().shape.section, station, -Math.sin(rollRad), Math.cos(rollRad));
      return { min: low * scale, max: high * scale, lateral: 0 };
    },
    place() {}, previewCut() {}, anvilLiftM: () => 0, probeLowest: () => ({ x: [], y: [], z: [] }),
  };
  const world = { anvil: ANVIL_GEOMETRY, billetAnchors: { anvil: { quaternion: new Quaternion() } } };
  const anvil = createAnvil({
    world, billet, hammerRig: { pose() {}, hide() {} }, hands, realDamage: () => opts.realDamage ?? false,
    ...(opts.tools ? { tools: { show() {} } } : {}),
  } as never);
  const idle = (id: StationId): StationController => ({
    id, enter() {}, exit() {}, release() {}, reset() {}, debugState: () => ({}), pose: () => null,
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
  });
  let t = 0;
  /** Every remark the applier passed on to the HUD, in order. */
  const remarks: string[] = [];
  const effects = createEffects({
    store, sim: { send() {}, latest: () => snapshot }, timeS: () => t, remark: (text) => remarks.push(text), flint() {},
    landed() {}, newPiece() {},
  }, { roam: idle('roam'), anvil, inspect: idle('inspect'), vise: idle('vise'), grindstone: idle('grindstone') },
  { station: 'anvil', lit: true });

  const mouse = { pressed: false, released: false, dx: 0, dy: 0, tilting: false, notches: 0 };
  /** Keys pressed this frame. */
  const keys = new Set<string>();
  /** Keys held down until let go. */
  const down = new Set<string>();
  const input = {
    pressed: (code: string) => keys.has(code), held: (code: string) => down.has(code), down: (code: string) => down.has(code),
    look: () => ({ dx: mouse.dx, dy: mouse.dy }),
    rightPressed: () => false, rightHeld: () => mouse.tilting, wheelDelta: () => mouse.notches, wheel: () => 0 as const,
    leftPressed: () => mouse.pressed, leftReleased: () => mouse.released, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: DT, timeS: t, active: true, input: input as never, camera, target: null,
    piece: store.piece(), location: store.location(), lit: true, snapshot,
  });
  anvil.reset(store.piece());
  anvil.enter(frame(), 'roam');

  /** One frame as the engine runs it. */
  const tick = (): StationHud => {
    const step = anvil.step(frame());
    effects.apply(step.effects, frame);
    mouse.pressed = mouse.released = mouse.tilting = false;
    mouse.dx = mouse.dy = mouse.notches = 0;
    keys.clear();
    // The engine eases the shown roll after the step, before the pose.
    hands.settle(DT);
    anvil.pose(frame());
    const hud = anvil.hud(frame());
    t += DT;
    return hud;
  };
  return {
    store, anvil, tick, frame, snapshot, hands, remarks,
    /** Moves the aim along the bar, and across it toward the smith, by mouse travel (px); the stand-in camera looks straight along the anvil. */
    aim(px: number, acrossPx = 0) {
      mouse.dx = px;
      mouse.dy = acrossPx;
      return tick();
    },
    /** The bar rolled by whole notches of the wheel. */
    roll(notches: number) {
      mouse.notches = notches;
      return tick();
    },
    /** The tong end raised by mouse travel (px) with the right button held. */
    tilt(px: number) {
      mouse.tilting = true;
      mouse.dy = -px;
      return tick();
    },
    /** A key pressed for one frame (`KeyQ`); the HUD of that frame. */
    press(code: string) {
      keys.add(code);
      return tick();
    },
    /** A key held for `frames` frames, then let go; the HUD of the frame it was let go. */
    hold(code: string, frames: number, each: (hud: StationHud) => void = () => {}) {
      down.add(code);
      for (let n = 0; n < frames; n++) each(tick());
      down.delete(code);
      return tick();
    },
    /** The hand stands still while the advice line tries its blows (`core/stations/coach.ts`); the HUD with the whole answer. */
    read(): StationHud {
      let hud = tick();
      for (let s = DT; s < READ_S; s += DT) hud = tick();
      return hud;
    },
    /** A full-power blow at the aim; the HUD of the frame it landed on. */
    blow(): StationHud {
      mouse.pressed = true;
      for (let s = 0; s < HAMMERING.windUpS + 0.05; s += DT) tick();
      mouse.released = true;
      tick();
      let hud = tick();
      for (let s = DT; s < HAMMERING.downswingS + DT; s += DT) hud = tick();
      return hud;
    },
  };
}

/** The strip's title, before the guide and the hammer. */
export const title = (hud: StationHud): string | undefined => hud.anvil?.name.split('   /   ')[0];
