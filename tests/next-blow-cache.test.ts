/**
 * Round 4 follow-up: the anvil's trial blows for the advice line are kept between frames. The readout is built every
 * frame; with nothing changing the forge is struck once per heat refresh (`TRIAL_REFRESH_S`), and aim, die, power,
 * roll, rest, guide or shape strike afresh at once. The trials strike one bar kept for them, never the live one.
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
import { createNextBlow, TRIAL_REFRESH_S, trialBlow, webUnderDie, type TrialAsk } from '../src/core/stations/nextBlow';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationAt } from '../src/forge/bench';
import { projectRange } from '../src/forge/section';
import { newContact } from '../src/game/contact';
import { blowEnergyJ, PEEN_YAW_RAD, POWER_CAPS } from '../src/game/hammering';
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
  it('with nothing changing, the forge is struck at most once per heat refresh, a tap and each key at a time', () => {
    const { shape, centre } = nearGuide();
    const r = rig(shape, 'Short sword', 1250);
    r.aimAt(centre);
    r.tick(['KeyR']);
    r.tick(['KeyR']);
    const strike = vi.spyOn(forge, 'applyStrike');
    const frames = 600;
    const refreshes = Math.ceil(frames / 60 / TRIAL_REFRESH_S);
    const advice = new Set<string | undefined>();
    for (let k = 0; k < frames; k++) advice.add(r.tick());
    // At key 3 a set is a tap and keys 1 to 3: four blows, struck together.
    expect(strike.mock.calls.length % 4).toBe(0);
    expect(strike.mock.calls.length).toBeLessThanOrEqual(4 * (refreshes + 1));
    expect(strike.mock.calls.length).toBeGreaterThan(0);
    // And the line is the one the trials give, every frame.
    expect([...advice]).toEqual(['Press 2 for a lighter blow: a full 90 J one goes past the guide here']);
  });

  it('within a refresh, nothing is struck; a heat change alone waits for the refresh', () => {
    const { shape, centre } = nearGuide();
    const r = rig(shape, 'Short sword', 1250);
    r.aimAt(centre);
    r.tick(['KeyR']);
    r.tick(['KeyR']);
    // Wait out the refresh so the next frame strikes, then count the frames after it.
    for (let k = 0; k < 30; k++) r.tick();
    const strike = vi.spyOn(forge, 'applyStrike');
    let k = 0;
    while (strike.mock.calls.length === 0 && k++ < 60) r.tick();
    strike.mockClear();
    r.snapshot.surfaceK.fill(1240);
    const within = Math.floor(TRIAL_REFRESH_S * 60) - 2;
    for (let n = 0; n < within; n++) r.tick();
    expect(strike).not.toHaveBeenCalled();
    for (let n = 0; n < 4; n++) r.tick();
    expect(strike).toHaveBeenCalledTimes(4);
  });

  it('a new aim station, die, power or shape strikes afresh on the next frame', () => {
    const { shape, centre } = nearGuide();
    const r = rig(shape, 'Short sword', 1250);
    r.aimAt(centre);
    r.tick(['KeyR']);
    r.tick(['KeyR']);
    r.tick();
    const strike = vi.spyOn(forge, 'applyStrike');
    const freshAfter = (change: () => void, blows: number) => {
      r.tick();
      strike.mockClear();
      change();
      expect(strike).toHaveBeenCalledTimes(blows);
      strike.mockClear();
      r.tick();
      expect(strike).not.toHaveBeenCalled();
    };
    // Power: key 1 tries a tap and key 1.
    freshAfter(() => r.tick(['Digit1']), 2);
    freshAfter(() => r.tick(['Digit3']), 4);
    // The aim, a station along.
    freshAfter(() => r.aimAt(centre + shape.ds[24]!), 4);
    freshAfter(() => r.aimAt(centre), 4);
    // The die: R from the peen along goes to the face.
    freshAfter(() => r.tick(['KeyR']), 4);
    // The shape, changed in place as a blow changes it.
    freshAfter(() => {
      for (let s = 0; s < 16; s++) shape.section[(30 * 16 + s) * 2 + 1] *= 0.99;
      r.tick();
    }, 4);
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
  const ask = (centre: number): TrialAsk => ({
    atM: centre, rollRad: 0, hammer: 'peen', yawRad: PEEN_YAW_RAD.along, power: 3, pattern: 'Short sword', station: 24,
    carbonPct: STOCK.carbonPct,
  });

  it('hands back what a one-off trial blow gives, for a tap and each key', () => {
    const { shape, centre } = nearGuide();
    const contact = newContact();
    const state = hotState(1250);
    const kept = createNextBlow().afterBlows(shape, state, contact, 'tang', ask(centre), 0);
    const rest = { held: 'tang' as const, clearanceM: contact.clearanceM, contact01: contact.contact01, support: contact.support };
    for (const key of ['tap', 1, 2, 3] as const) {
      const once = trialBlow(shape, state, {
        atM: centre, rollRad: 0, energyJ: blowEnergyJ(key === 'tap' ? 0 : POWER_CAPS[key]), hammer: 'peen',
        die: { yawRad: PEEN_YAW_RAD.along }, rest,
      }, STOCK.carbonPct, 'Short sword', 24);
      expect(kept[key]).toEqual(once);
    }
  });

  it('a new roll, rest, guide, steel or shape strikes afresh; the same ask within the refresh does not', () => {
    const { shape, centre } = nearGuide();
    const contact = newContact();
    const state = hotState(1250);
    const next = createNextBlow();
    const strike = vi.spyOn(forge, 'applyStrike');
    const count = (change: Partial<TrialAsk>, nowS = 0.1) => {
      strike.mockClear();
      next.afterBlows(shape, state, contact, 'tang', { ...ask(centre), ...change }, nowS);
      return strike.mock.calls.length;
    };
    expect(count({}, 0)).toBe(4);
    expect(count({})).toBe(0);
    // The aim within the station is kept until the refresh; the station is the key.
    expect(count({ atM: centre + 0.001 })).toBe(0);
    expect(count({ rollRad: Math.PI / 2 })).toBe(4);
    expect(count({})).toBe(4);
    expect(count({ pattern: 'Paddle' })).toBe(4);
    expect(count({})).toBe(4);
    expect(count({ carbonPct: 0.8 })).toBe(4);
    expect(count({})).toBe(4);
    contact.clearanceM[3] = 0.002;
    expect(count({})).toBe(4);
    expect(count({})).toBe(0);
    // The bar changed in place, the rest as it was: one station's section, then one slab's length.
    shape.section[(30 * 16 + 5) * 2 + 1] *= 0.99;
    expect(count({})).toBe(4);
    expect(count({})).toBe(0);
    shape.ds[40] *= 1.01;
    expect(count({})).toBe(4);
    expect(count({})).toBe(0);
    strike.mockClear();
    next.afterBlows(shape, state, contact, 'tip', ask(centre), 0.1);
    expect(strike).toHaveBeenCalledTimes(4);
  });

  it('the refresh: kept for TRIAL_REFRESH_S, struck afresh at it and when the clock goes back', () => {
    const { shape, centre } = nearGuide();
    const contact = newContact();
    const state = hotState(1250);
    const next = createNextBlow();
    const strike = vi.spyOn(forge, 'applyStrike');
    const at = (nowS: number) => {
      strike.mockClear();
      next.afterBlows(shape, state, contact, 'tang', ask(centre), nowS);
      return strike.mock.calls.length;
    };
    expect(at(1)).toBe(4);
    expect(at(1 + TRIAL_REFRESH_S * 0.99)).toBe(0);
    expect(at(1 + TRIAL_REFRESH_S)).toBe(4);
    expect(at(0.5)).toBe(4);
  });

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
