/**
 * The fit's change on the anvil panel (playtest F1): "(+1.2)" is what the blow just struck did, and nothing else.
 * And the panel's title says which face is up (round 3).
 * The anvil controller runs against a stand-in world, billet rig and hammer, with the engine's frame order played:
 * step, its effects through the one applier, pose, then the HUD.
 */
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion } from 'three';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationId } from '../src/contracts/station';
import { createAnvil } from '../src/core/stations/anvil';
import { createEffects } from '../src/core/stations/effects';
import { createHands } from '../src/core/stations/hands';
import type { StationController, StationFrame, StationHud } from '../src/core/stations/station';
import { createWorkpieceStore } from '../src/core/workpiece';
import { abrade, stationAt } from '../src/forge/bench';
import { fit } from '../src/forge/patterns';
import { projectRange } from '../src/forge/section';
import { HAMMERING } from '../src/game/hammering';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../src/world/layout';

const DT = 1 / 60;

function rig(tempK = 1250) {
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
  const anvil = createAnvil({ world, billet, hammerRig: { pose() {}, hide() {} }, hands } as never);
  const idle = (id: StationId): StationController => ({
    id, enter() {}, exit() {}, release() {}, reset() {}, debugState: () => ({}), pose: () => null,
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
  });
  let t = 0;
  const effects = createEffects({
    store, sim: { send() {}, latest: () => snapshot }, timeS: () => t, remark() {}, flint() {}, landed() {}, newPiece() {},
  }, { roam: idle('roam'), anvil, inspect: idle('inspect'), vise: idle('vise'), grindstone: idle('grindstone') },
  { station: 'anvil', lit: true });

  const mouse = { pressed: false, released: false, dx: 0 };
  /** Keys pressed this frame. */
  const keys = new Set<string>();
  const input = {
    pressed: (code: string) => keys.has(code), held: () => false, down: () => false, look: () => ({ dx: mouse.dx, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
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
    mouse.pressed = mouse.released = false;
    mouse.dx = 0;
    keys.clear();
    // The engine eases the shown roll after the step, before the pose.
    hands.settle(DT);
    anvil.pose(frame());
    const hud = anvil.hud(frame());
    t += DT;
    return hud;
  };
  return {
    store, anvil, tick, frame,
    /** Moves the aim along the bar by mouse travel (px); the stand-in camera looks straight along the anvil. */
    aim(px: number) {
      mouse.dx = px;
      return tick();
    },
    /** A key pressed for one frame (`KeyQ`); the HUD of that frame. */
    press(code: string) {
      keys.add(code);
      return tick();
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

/** The "(+1.2)" after the fit on the panel, or null. */
const change = (hud: StationHud): string | null => /fit (\([+-]\d+\.\d\))/.exec(hud.anvil?.name ?? '')?.[1] ?? null;
const percent = (hud: StationHud): number => Number(/(\d+\.\d)% fit/.exec(hud.anvil?.name ?? '')?.[1]);

describe('the fit change on the anvil panel', () => {
  it('shows what the blow just struck did, and no change after a blow that moved nothing', () => {
    const r = rig();
    const before = percent(r.tick());
    const struck = r.blow();
    expect(percent(struck)).toBeGreaterThan(before);
    expect(change(struck)).toBe(`(+${(percent(struck) - before).toFixed(1)})`);
    // It stays while nothing else happens: it is still the last blow's.
    expect(change(r.tick())).toBe(change(struck));
    // Aimed by the tongs, where the bar hangs over the step: the blow lands with no energy and moves nothing. The fit
    // is where it was, and the panel claims no progress for it.
    r.aim(-1e6);
    const shape = r.store.piece().shape.section.slice();
    const dead = r.blow();
    expect(r.anvil.debugState()).toMatchObject({ aimM: HAMMERING.jawClearM, lastHit: 0 });
    expect(r.store.piece().shape.section).toEqual(shape);
    expect(percent(dead)).toBe(percent(struck));
    expect(change(dead)).toBeNull();
  });

  it('does not report bench work between visits as a blow', () => {
    const r = rig();
    r.tick();
    expect(change(r.blow())).not.toBeNull();
    // Off to the vise: a file takes 1 mm off one edge of the blade's stations. The fit moves without a blow.
    r.anvil.exit(r.frame());
    r.store.move('vise');
    const before = fit(r.store.piece().shape, 'Spatula');
    const pass = abrade(r.store.piece().shape, { fromM: 0.15, toM: 0.28, nu: 1, nv: 0, depthM: 0.002, minEdgeM: 0 });
    r.store.remove(pass.shape, pass.source, pass.slots);
    expect(Math.abs(fit(r.store.piece().shape, 'Spatula') - before)).toBeGreaterThan(0.002);
    r.store.move('anvil');
    r.anvil.enter(r.frame(), 'roam');
    expect(change(r.tick())).toBeNull();
    // And the next blow is reported from where the bench left it.
    const struck = r.blow();
    expect(change(struck)).not.toBeNull();
  });

  it('reports nothing but a blow as one: a fit moved by other work at the anvil drops the last blow\'s change', () => {
    const r = rig();
    r.tick();
    expect(change(r.blow())).not.toBeNull();
    const pass = abrade(r.store.piece().shape, { fromM: 0.15, toM: 0.28, nu: 1, nv: 0, depthM: 0.001, minEdgeM: 0 });
    r.store.remove(pass.shape, pass.source, pass.slots);
    expect(change(r.tick())).toBeNull();
  });
});

/** The strip's title, before the guide and the hammer. */
const title = (hud: StationHud): string | undefined => hud.anvil?.name.split('   /   ')[0];

describe('the strip title says which face is up (round 3 item 3)', () => {
  it('nothing on the square stock; "bar flat" once blows make it plainly wide; "bar on edge" the frame Q turns it', () => {
    const r = rig();
    expect(title(r.tick())).toBe('Side view');
    // Flat blows at the aim thin the bar and widen it, until it is 1.3 times as wide as it is thick there.
    let hud = r.tick();
    for (let blows = 0; blows < 40 && title(hud) === 'Side view'; blows++) hud = r.blow();
    expect(title(hud)).toBe('Side view  ·  bar flat');
    // Q: the title reads off the roll asked for, so it names the edge while the bar is still turning on screen.
    hud = r.press('KeyQ');
    const shown = (r.anvil.debugState() as { bar: { rollRad: number } }).bar.rollRad;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(Math.PI / 4);
    expect(title(hud)).toBe('Width  ·  bar on edge');
    // X squares the roll and keeps the edge up; Q lays it on its other face.
    expect(title(r.press('KeyX'))).toBe('Width  ·  bar on edge');
    expect(title(r.press('KeyQ'))).toBe('Side view  ·  bar flat');
  });
});

/**
 * The face the advice line says is up now: "strike flat" means it lies flat, "Q, then strike the edge" means a
 * quarter turn stands it on edge, so it lies flat now. Null when the line names no face.
 */
const adviceLie = (hud: StationHud): 'flat' | 'edge' | null => {
  const said = /(Q, then )?strike (flat|the edge)/.exec(hud.anvil?.advice ?? '');
  if (!said) return null;
  const face = said[2] === 'flat' ? 'flat' : 'edge';
  return said[1] ? (face === 'flat' ? 'edge' : 'flat') : face;
};
const titleLie = (hud: StationHud): 'flat' | 'edge' | null =>
  /bar (flat|on edge)/.exec(title(hud) ?? '')?.[1] === 'flat' ? 'flat' : /bar on edge/.test(title(hud) ?? '') ? 'edge' : null;

describe('the advice line and the title mean the same face by "flat" (round 3b item 2)', () => {
  it('struck on edge from the stock until the section is oblong: both say it lies flat, and both follow the Q', () => {
    // The chisel player's nine blows: a Knife guide, Q once, then the face again and again on what was the edge.
    const r = rig();
    r.store.setGuide('Knife');
    r.press('KeyQ');
    let hud = r.tick();
    for (let blows = 0; blows < 40 && titleLie(hud) === null; blows++) hud = r.blow();
    // So narrow for its thickness, the station wants the peen along the bar (strike v2 phase B), and the line names
    // the face to strike only with that die in hand: R twice takes it up.
    r.press('KeyR');
    hud = r.press('KeyR');
    // Edge blows narrowed the guide's width and thickened it: the thickness is now the broad face, and it is up.
    expect(title(hud)).toBe('Width  ·  bar flat');
    expect(hud.anvil?.advice).toMatch(/Q, then strike the edge/);
    expect(adviceLie(hud)).toBe('flat');
    // Q: the title says it is on edge, and the advice strikes it as it lies.
    hud = r.press('KeyQ');
    expect(titleLie(hud)).toBe('edge');
    expect(adviceLie(hud)).toBe('edge');
    expect(hud.anvil?.advice).not.toMatch(/Q, then/);
  });
});
