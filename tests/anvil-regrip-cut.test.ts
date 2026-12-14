/**
 * Review C2: G then C in one frame (docs/16 U2) takes the other end before the cut opens, so the anvil controller
 * must plan the cut against that end, not the one the frame still shows. The controller runs against a stand-in
 * world, billet rig and hammer, in the engine's frame order: step, its effects through the one applier, then pose.
 */
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion } from 'three';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationId } from '../src/contracts/station';
import { createAnvil } from '../src/core/stations/anvil';
import { createEffects } from '../src/core/stations/effects';
import { createHands } from '../src/core/stations/hands';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore } from '../src/core/workpiece';
import { stationAt } from '../src/forge/bench';
import { planCut } from '../src/forge/cut';
import { projectRange } from '../src/forge/section';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../src/world/layout';

function rig() {
  const store = createWorkpieceStore();
  store.move('anvil');
  store.setGrip({ end: 'tip', fromEndM: 0 });
  const snapshot: SimSnapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(1250);
  snapshot.coreK.fill(1250);
  const hands = createHands();
  const previews: (Float32Array | null)[] = [];
  const billet = {
    stationAt: (atM: number) => stationAt(store.piece().shape, atM),
    extent(station: number, rollRad: number, scale = 1) {
      const [low, high] = projectRange(store.piece().shape.section, station, -Math.sin(rollRad), Math.cos(rollRad));
      return { min: low * scale, max: high * scale, lateral: 0 };
    },
    place() {}, previewCut: (planes: Float32Array | null) => void previews.push(planes),
    anvilLiftM: () => 0, probeLowest: () => ({ x: [], y: [], z: [] }),
  };
  const world = { anvil: ANVIL_GEOMETRY, billetAnchors: { anvil: { quaternion: new Quaternion() } } };
  const anvil = createAnvil({ world, billet, hammerRig: { pose() {}, hide() {} }, hands } as never);
  const idle = (id: StationId): StationController => ({
    id, enter() {}, exit() {}, release() {}, reset() {}, debugState: () => ({}), pose: () => null,
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
  });
  const effects = createEffects({
    store, sim: { send() {}, latest: () => snapshot }, timeS: () => 0, remark() {}, flint() {}, landed() {}, newPiece() {},
  }, { roam: idle('roam'), anvil, inspect: idle('inspect'), vise: idle('vise'), grindstone: idle('grindstone') },
  { station: 'anvil', lit: true });

  /** Keys down this frame (held or tapped) and pressed this frame. */
  const keys = { down: new Set<string>(), pressed: new Set<string>() };
  const input = {
    pressed: (code: string) => keys.pressed.has(code), held: (code: string) => keys.down.has(code),
    down: (code: string) => keys.down.has(code), look: () => ({ dx: 0, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
    leftPressed: () => false, leftReleased: () => false, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active: true, input: input as never, camera, target: null,
    piece: store.piece(), location: store.location(), lit: true, snapshot,
  });
  anvil.reset(store.piece());
  anvil.enter(frame(), 'roam');
  return {
    store, anvil, hands, previews,
    /** One frame as the engine runs it, with these keys. */
    tick(down: string[] = [], pressed: string[] = []) {
      keys.down = new Set(down);
      keys.pressed = new Set(pressed);
      effects.apply(anvil.step(frame()).effects, frame);
      anvil.pose(frame());
    },
  };
}

describe('the cut opened on the frame G takes the other end (review C2)', () => {
  it('is planned against the tang the rule took, not the tip the frame still showed, on an odd quarter turn', () => {
    const r = rig();
    // Held by the tip, turned a quarter: the bar on its side, where the grip's end flips the cut's face.
    r.hands.state = { ...r.hands.state, rollTargetRad: Math.PI / 2, rollRad: Math.PI / 2 };
    r.tick(['KeyG'], ['KeyG']);
    // G's release and C in the same frame.
    r.tick([], ['KeyC']);
    expect(r.store.piece().grip.end).toBe('tang');
    const shown = r.previews.at(-1);
    expect(shown).toBeInstanceOf(Float32Array);
    const aimM = (r.anvil.debugState() as { aimM: number }).aimM;
    const shape = r.store.piece().shape;
    const tang = planCut(shape, 'Bevel', aimM, 1, .5).planes;
    const tip = planCut(shape, 'Bevel', aimM, -1, .5).planes;
    // The two ends do disagree here, so the check below can tell them apart.
    expect(Array.from(tang)).not.toEqual(Array.from(tip));
    expect(Array.from(shown!)).toEqual(Array.from(tang));
  });
});
