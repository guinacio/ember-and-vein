/**
 * Review of strike v2 C, item 2: a break that drops the tang end of a bar held by the tip. The aim is measured from
 * the tang, so without a rebase it lands on other metal, toward the tongs. The real anvil controller runs against a
 * stand-in world, billet rig and hammer, in the engine's frame order, with the break applied through the one applier.
 */
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion } from 'three';
import type { StrikeInput } from '../src/contracts/billet';
import { STOCK } from '../src/contracts/constants';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationId } from '../src/contracts/station';
import type { Grip } from '../src/contracts/workpiece';
import { createAnvil } from '../src/core/stations/anvil';
import { createEffects, type OffcutEffect } from '../src/core/stations/effects';
import { createHands } from '../src/core/stations/hands';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { sever, type Severance } from '../src/forge/sever';
import { stationAt } from '../src/forge/bench';
import { projectRange } from '../src/forge/section';
import { HAMMERING } from '../src/game/hammering';
import { AIM_M_PER_PX } from '../src/game/stations/anvil';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { rig as anvilRig } from './helpers/anvilRig';

/** A flat bar 1.6 mm thick at 1300 K: one peen blow drives it through. */
function rig(grip: Grip) {
  const store = createWorkpieceStore();
  store.load({ ...newPiece(), grip, shape: forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM: 0.0016 }) }, 'anvil');
  const snapshot: SimSnapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(1300);
  snapshot.coreK.fill(1300);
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
  const offcuts: OffcutEffect[] = [];
  const effects = createEffects({
    store, sim: { send() {}, latest: () => snapshot }, timeS: () => 0, remark() {}, flint() {}, landed() {}, newPiece() {},
    realDamage: () => true, offcut: (o) => void offcuts.push(o),
  }, { roam: idle('roam'), anvil, inspect: idle('inspect'), vise: idle('vise'), grindstone: idle('grindstone') },
  { station: 'anvil', lit: true });
  let dx = 0;
  const input = {
    pressed: () => false, held: () => false, down: () => false, look: () => ({ dx, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
    leftPressed: () => false, leftReleased: () => false, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active: true, input: input as never, camera, target: null,
    piece: store.piece(), location: store.location(), lit: true, snapshot,
  });
  const tick = () => {
    effects.apply(anvil.step(frame()).effects, frame);
    anvil.pose(frame());
    dx = 0;
  };
  anvil.reset(store.piece());
  anvil.enter(frame(), 'roam');
  tick();
  const aim = () => (anvil.debugState() as { aimM: number }).aimM;
  const lengthM = () => forge.lengthM(store.piece().shape);
  return {
    store, offcuts, aim, lengthM,
    /** Moves the aim to `atM` from the tang with the mouse, as the player does. */
    aimAt(atM: number) {
      dx = (atM - aim()) / AIM_M_PER_PX * (grip.end === 'tang' ? 1 : -1);
      tick();
      expect(aim()).toBeCloseTo(atM, 9);
    },
    /** A peen blow at `atM` through the applier, then a frame, as the engine runs it. */
    strike(atM: number) {
      const blow: StrikeInput = { atM, rollRad: 0, energyJ: 90, hammer: 'peen', die: { yawRad: 0 } };
      effects.apply([{ type: 'strike', blow, energy01: 1 }], frame);
      tick();
    },
  };
}

describe('the aim after a break (review of strike v2 C, item 2)', () => {
  it('tip held, the tang end falls: the aim stays on the same metal, the same distance from the tongs', () => {
    const r = rig({ end: 'tip', fromEndM: 0 });
    r.aimAt(0.2);
    const fromTongs = r.lengthM() - r.aim();
    r.strike(0.1);
    expect(r.offcuts).toHaveLength(1);
    expect(r.offcuts[0]!.end).toBe('tang');
    // The aim moved by exactly what fell, so it is where it was on the struck bar (the kept length and the offcut).
    const struckM = r.lengthM() + r.offcuts[0]!.lengthM;
    expect(r.lengthM() - r.aim()).toBeCloseTo(struckM - 0.2, 9);
    expect(r.aim()).toBeGreaterThan(0);
    // The blow drew the metal between the aim and the tang a few mm longer, as any blow does; the aim keeps its
    // place from the tang over a blow, so it ends no nearer the tongs than it began.
    expect(r.lengthM() - r.aim()).toBeGreaterThanOrEqual(fromTongs - 1e-9);
    expect(r.lengthM() - r.aim()).toBeLessThan(fromTongs + 0.01);
  });

  it('tip held, the aim on the metal that fell: it goes to the new free end, not toward the tongs', () => {
    const r = rig({ end: 'tip', fromEndM: 0 });
    r.aimAt(0.15);
    const fromTongs = r.lengthM() - r.aim();
    r.strike(0.15);
    expect(r.offcuts).toHaveLength(1);
    expect(r.aim()).toBe(0);
    // Nearer the tongs than before only because the bar is now shorter than that.
    expect(r.lengthM()).toBeLessThan(fromTongs);
    expect(r.lengthM() - r.aim()).toBeGreaterThan(HAMMERING.jawClearM);
  });

  it('tang held, the tip falls: the aim does not move', () => {
    const r = rig({ end: 'tang', fromEndM: 0 });
    r.aimAt(0.1);
    r.strike(0.2);
    expect(r.offcuts).toHaveLength(1);
    expect(r.offcuts[0]!.end).toBe('tip');
    expect(r.aim()).toBeCloseTo(0.1, 12);
  });
});

it('tip held, the tang end falls: a cut begun on the hardy stays where it was made', () => {
  const r = anvilRig(1400, { tools: true });
  r.hold('KeyG', 2);
  expect(r.store.piece().grip.end).toBe('tip');
  r.press('KeyT');
  const begun = r.blow().anvil!;
  expect(begun.kerf!.depth01).toBeGreaterThan(0.2);
  const out = sever(r.store.piece().shape, 0.02, 'tip') as Severance;
  r.store.remove(out.shape, out.source);
  r.anvil.tangTrimmed!(0.02, r.store.piece());
  // The bar lies as it lay in the tongs, so the hardy still stands in its cut.
  const after = r.tick().anvil!;
  expect(after.kerf?.depth01).toBeCloseTo(begun.kerf!.depth01, 6);
  expect(after.advice).toMatch(/% through\. Keep striking/);
});
