/**
 * Round 4 playtest, items 2 and 3, through the real anvil controller (stand-in world, billet rig and hammer, as in
 * the other anvil tests): the advice line the panel gets. Freehand shows the parting warning when the next blow at the
 * key in use could part the web under the peen; with a guide, the line asks for a lighter key when the anvil's own
 * trial blow at the key in use would carry the station past the guide.
 */
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion } from 'three';
import type { BilletShape, Pattern } from '../src/contracts/billet';
import { STOCK } from '../src/contracts/constants';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationId } from '../src/contracts/station';
import { createAnvil } from '../src/core/stations/anvil';
import { createEffects } from '../src/core/stations/effects';
import { createHands } from '../src/core/stations/hands';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationAt } from '../src/forge/bench';
import { compareStation } from '../src/forge/patterns';
import { projectRange } from '../src/forge/section';
import { markOf, PARTING_ADVICE, PARTING_WEB_M } from '../src/game/guidance';
import { PEEN_YAW_RAD } from '../src/game/hammering';
import { AIM_M_PER_PX } from '../src/game/stations/anvil';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { hotState } from './helpers/smith';

function rig(shape: BilletShape, guide: Pattern | null, tempK = 1300) {
  const store = createWorkpieceStore();
  store.load({ ...newPiece(), shape, guide }, 'anvil');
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
  let dx = 0;
  let pressed = new Set<string>();
  const input = {
    pressed: (code: string) => pressed.has(code), held: () => false, down: () => false, look: () => ({ dx, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
    leftPressed: () => false, leftReleased: () => false, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active: true, input: input as never, camera, target: null,
    piece: store.piece(), location: store.location(), lit: true, snapshot,
  });
  const tick = (keys: string[] = []) => {
    pressed = new Set(keys);
    effects.apply(anvil.step(frame()).effects, frame);
    anvil.pose(frame());
    dx = 0;
  };
  anvil.reset(store.piece());
  anvil.enter(frame(), 'roam');
  tick();
  const aim = () => (anvil.debugState() as { aimM: number }).aimM;
  return {
    tick,
    aimAt(atM: number) {
      dx = (atM - aim()) / AIM_M_PER_PX;
      tick();
      expect(aim()).toBeCloseTo(atM, 9);
    },
    advice: () => anvil.hud(frame()).anvil?.advice,
  };
}

/** A flat bar `thicknessM` thick, the stock's width. */
const plate = (thicknessM: number) => forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM });

describe('Freehand shows the parting warning (round 4, item 2a)', () => {
  it('under the peen across, at a web the next full blow could part, and not under the face or on thick stock', () => {
    // 1.6 mm: under the peen across's 1.7 mm at every key.
    expect(PARTING_WEB_M[3].peenAcross).toBeGreaterThan(0.0016);
    const r = rig(plate(0.0016), null);
    r.aimAt(0.2);
    expect(r.advice()).toBeUndefined();
    r.tick(['KeyR']);
    expect(r.advice()).toBe(PARTING_ADVICE);
    const thick = rig(forge.createStock(STOCK), null);
    thick.aimAt(0.2);
    thick.tick(['KeyR']);
    expect(thick.advice()).toBeUndefined();
  });

  it('reads the key in use: the peen along at key 1 does not part 1.6 mm, at key 3 it can', () => {
    expect(PARTING_WEB_M[1].peenAlong).toBeLessThan(0.0016);
    expect(PARTING_WEB_M[3].peenAlong).toBeGreaterThanOrEqual(0.0016);
    const r = rig(plate(0.0016), null);
    r.aimAt(0.2);
    r.tick(['KeyR']);
    r.tick(['KeyR']);
    expect(r.advice()).toBe(PARTING_ADVICE);
    r.tick(['Digit1']);
    expect(r.advice()).toBeUndefined();
    r.tick(['Digit3']);
    expect(r.advice()).toBe(PARTING_ADVICE);
  });

  it('reads the thinnest web the die reaches, not only the station under the aim', () => {
    // A 1.6 mm groove one station wide, and the aim a station beside it, still under the peen along's 32 mm.
    const shape = forge.createStock(STOCK);
    const r0 = rig(shape, null);
    const at = stationAt(shape, 0.2);
    // Flatten station `at` alone to 1.6 mm along v.
    for (let s = 0; s < 16; s++) shape.section[(at * 16 + s) * 2 + 1] *= 0.0016 / STOCK.thicknessM;
    const next = shape.ds.slice(0, at + 1).reduce((x, d) => x + d, 0) + shape.ds[at + 1]! / 2;
    r0.aimAt(next);
    r0.tick(['KeyR']);
    r0.tick(['KeyR']);
    expect(r0.advice()).toBe(PARTING_ADVICE);
  });
});

describe('with a guide, the line asks for a lighter key from the anvil\'s own trial blow (round 4, item 3)', () => {
  it('Short sword station 24, near the guide after full blows: "Press 2" at 90 J, not once struck lighter', () => {
    // The blows a 90 J player made there following the line (tests/guidance.test.ts): the face, then the peen along.
    const shape = forge.createStock(STOCK);
    const i = 24;
    const centre = shape.ds.slice(0, i).reduce((x, d) => x + d, 0) + shape.ds[i]! / 2;
    const blows = [['face', 0], ['peen', PEEN_YAW_RAD.along], ['peen', PEEN_YAW_RAD.along], ['peen', PEEN_YAW_RAD.along], ['peen', PEEN_YAW_RAD.along]] as const;
    for (const [hammer, yawRad] of blows) {
      forge.applyStrike(shape, hotState(1250), { atM: centre, rollRad: 0, energyJ: 90, hammer, die: { yawRad } }, STOCK.carbonPct);
    }
    const n = compareStation(shape, 'Short sword', i)!;
    expect(markOf(n)).toBe('thick');
    const r = rig(shape, 'Short sword', 1250);
    r.aimAt(centre);
    // R twice: the peen along the bar, the die the line named last.
    r.tick(['KeyR']);
    r.tick(['KeyR']);
    expect(r.advice()).toMatch(/^Press [12] for a lighter blow: a full 90 J one goes past the guide here$/);
    // At key 1 a full blow does not go past here: the line goes back to the guide's advice.
    r.tick(['Digit1']);
    expect(r.advice()).not.toMatch(/lighter|Tap/);
  });
});
