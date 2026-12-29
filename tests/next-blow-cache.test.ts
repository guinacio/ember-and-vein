/**
 * Round 4 follow-up: the anvil's trial blows for the advice line (`coach.ts`) are kept between frames. The readout is
 * built every frame; with nothing changing the blows are tried once per heat refresh (`TRIAL_REFRESH_S`), a few on each
 * frame. A new die, key or shape tries them afresh at once, a new aim or pose once the hand has been still for a moment
 * (`COACH.stillS`: before, a sweep of the aim tried them all on every frame). The trials strike one bar kept for them,
 * never the live one.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Quaternion } from 'three';
import type { BilletShape, Pattern } from '../src/contracts/billet';
import { STOCK } from '../src/contracts/constants';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationId } from '../src/contracts/station';
import { createAnvil } from '../src/core/stations/anvil';
import { createEffects } from '../src/core/stations/effects';
import { createHands } from '../src/core/stations/hands';
import { COACH } from '../src/core/stations/coach';
import { createNextBlow, TRIAL_REFRESH_S, webUnderDie } from '../src/core/stations/nextBlow';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationAt } from '../src/forge/bench';
import { projectRange } from '../src/forge/section';
import { PEEN_YAW_RAD } from '../src/game/hammering';
import { AIM_M_PER_PX } from '../src/game/stations/anvil';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { cloneShape, hotState } from './helpers/smith';

afterEach(() => {
  vi.restoreAllMocks();
});

/** Short sword station 24 after the blows a 90 J player made there (tests/anvil-advice.test.ts): still thick. */
function nearGuide(): { shape: BilletShape; centre: number } {
  const shape = forge.createStock(STOCK);
  const i = 24;
  const centre = shape.ds.slice(0, i).reduce((x, d) => x + d, 0) + shape.ds[i]! / 2;
  const blows = [['face', 0], ['peen', PEEN_YAW_RAD.along], ['peen', PEEN_YAW_RAD.along], ['peen', PEEN_YAW_RAD.along], ['peen', PEEN_YAW_RAD.along]] as const;
  for (const [hammer, yawRad] of blows) {
    forge.applyStrike(shape, hotState(1250), { atM: centre, rollRad: 0, energyJ: 90, hammer, die: { yawRad } }, STOCK.carbonPct);
  }
  return { shape, centre };
}

/** Beside that groove the stock is as it was, so there is a blow worth striking (m along the bar). */
const THICK_M = 0.25;

/** The real anvil controller on stand-ins, as tests/anvil-advice.test.ts, with a clock the test moves. */
function rig(shape: BilletShape, guide: Pattern | null, tempK: number) {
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
  let timeS = 0;
  let pressed = new Set<string>();
  const input = {
    pressed: (code: string) => pressed.has(code), held: () => false, down: () => false, look: () => ({ dx, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
    leftPressed: () => false, leftReleased: () => false, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: 1 / 60, timeS, active: true, input: input as never, camera, target: null,
    piece: store.piece(), location: store.location(), lit: true, snapshot,
  });
  /** One frame as the engine runs it: step, effects, pose, then the HUD; the clock moves on 1/60 s. */
  const tick = (keys: string[] = []) => {
    pressed = new Set(keys);
    effects.apply(anvil.step(frame()).effects, frame);
    anvil.pose(frame());
    dx = 0;
    const advice = anvil.hud(frame()).anvil?.advice;
    timeS += 1 / 60;
    return advice;
  };
  anvil.reset(store.piece());
  anvil.enter(frame(), 'roam');
  tick();
  const aim = () => (anvil.debugState() as { aimM: number }).aimM;
  return {
    tick,
    snapshot,
    aimAt(atM: number) {
      dx = (atM - aim()) / AIM_M_PER_PX;
      return tick();
    },
  };
}

describe('the anvil keeps its trial blows between frames (round 4 follow-up)', () => {
  it('with nothing changing, the blows are tried once per heat refresh, and the line stays', () => {
    const { shape } = nearGuide();
    const r = rig(shape, 'Short sword', 1250);
    r.aimAt(THICK_M);
    // Until the search along the bar is through.
    for (let k = 0; k < 120; k++) r.tick();
    const strike = vi.spyOn(forge, 'applyStrike');
    let looks = 0, trying = false;
    const frames = 600, advice = new Set<string | undefined>();
    for (let k = 0; k < frames; k++) {
      strike.mockClear();
      advice.add(r.tick());
      const tried = strike.mock.calls.length > 0;
      if (tried && !trying) looks++;
      trying = tried;
    }
    expect(looks).toBeGreaterThan(0);
    expect(looks).toBeLessThanOrEqual(Math.ceil(frames / 60 / TRIAL_REFRESH_S) + 1);
    expect(advice.size).toBe(1);
    expect([...advice][0]).toMatch(/strike/);
  });

  it('a heat change alone waits for the refresh; a new die, key or shape is tried on the next frame, a new aim once it is still', () => {
    /** How many frames after `change` (its own is 0) the blows are tried, just after a look so that no refresh falls due. */
    const after = (change: (r: ReturnType<typeof rig>, shape: BilletShape) => void) => {
      const { shape } = nearGuide();
      const r = rig(shape, 'Short sword', 1250);
      r.aimAt(THICK_M);
      for (let k = 0; k < 120; k++) r.tick();
      const strike = vi.spyOn(forge, 'applyStrike');
      const tries = () => {
        const { length } = strike.mock.calls;
        strike.mockClear();
        return length > 0;
      };
      const refresh = 60 * TRIAL_REFRESH_S;
      for (let k = 0; !tries(); k++) { expect(k).toBeLessThanOrEqual(refresh); r.tick(); }
      do r.tick(); while (tries());
      change(r, shape);
      for (let n = 0; n < refresh; n++) {
        if (tries()) return n;
        r.tick();
      }
      return Infinity;
    };
    const still = Math.ceil(COACH.stillS * 60);
    expect(after((r) => { r.snapshot.surfaceK.fill(1240); r.tick(); })).toBeGreaterThan(still);
    expect(after((r) => r.tick(['Digit1']))).toBe(0);
    expect(after((r) => r.tick(['KeyR']))).toBe(0);
    const moved = after((r, shape) => r.aimAt(THICK_M + shape.ds[24]!));
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(still + 1);
    // The shape, changed in place as a blow changes it.
    expect(after((r, shape) => {
      for (let s = 0; s < 16; s++) shape.section[(30 * 16 + s) * 2 + 1] *= 0.99;
      r.tick();
    })).toBe(0);
  });

  it('strikes one bar kept for the trials, never the live one, and copies into it rather than making a new one', () => {
    const { shape, centre } = nearGuide();
    const before = cloneShape(shape);
    const r = rig(shape, 'Short sword', 1250);
    r.aimAt(centre);
    r.tick(['KeyR']);
    r.tick(['KeyR']);
    const strike = vi.spyOn(forge, 'applyStrike');
    for (let k = 0; k < 120; k++) r.tick();
    r.tick(['Digit2']);
    const bars = new Set(strike.mock.calls.map(([bar]) => bar));
    const materials = new Set(strike.mock.calls.map(([, material]) => material));
    expect(strike.mock.calls.length).toBeGreaterThan(4);
    expect(bars.size).toBe(1);
    expect(bars.has(shape)).toBe(false);
    expect(materials.size).toBe(1);
    expect(Array.from(shape.section)).toEqual(Array.from(before.section));
    expect(Array.from(shape.ds)).toEqual(Array.from(before.ds));
  });
});

describe('createNextBlow', () => {
  it('the web is kept while the bar, aim, die and roll stay, and read afresh when the bar changes in place', () => {
    const shape = forge.createStock(STOCK);
    const next = createNextBlow();
    const at = stationAt(shape, 0.2);
    expect(next.web(shape, 0.2, 0.032, 0)).toBe(webUnderDie(shape, 0.2, 0.032, 0));
    for (let s = 0; s < 16; s++) shape.section[(at * 16 + s) * 2 + 1] *= 0.5;
    const thinner = next.web(shape, 0.2, 0.032, 0);
    expect(thinner).toBe(webUnderDie(shape, 0.2, 0.032, 0));
    expect(thinner).toBeLessThan(STOCK.thicknessM * 0.6);
    expect(next.web(shape, 0.2, 0.032, Math.PI / 2)).toBe(webUnderDie(shape, 0.2, 0.032, Math.PI / 2));
    expect(next.web(shape, 0.25, 0.01, 0)).toBe(webUnderDie(shape, 0.25, 0.01, 0));
  });
});
