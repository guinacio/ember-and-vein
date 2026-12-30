/** Station rules driven by intents alone: no DOM, no three.js (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import type { Pattern } from '../src/contracts/billet';
import { STOCK, STRIKE_ENERGY_J } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import type { PieceLocation, PieceStatus } from '../src/contracts/workpiece';
import { TANG_GRIP } from '../src/game/grip';
import { HAMMERING, newHammer } from '../src/game/hammering';
import { restingHands } from '../src/game/hands';
import { followRise, narrate, resultLine, SPARKS_LOOKAHEAD_S, type HeatFacts } from '../src/game/narration';
import { newQuenchWatch, stepQuench } from '../src/game/quench';
import { kerfUnder, newAnvil, rebaseKerf, stepAnvil, releaseAnvil, type AnvilFacts, type AnvilIntents, type AnvilState } from '../src/game/stations/anvil';
import { inspectStart, stepInspect } from '../src/game/stations/inspect';
import { stepRoam, type RoamFacts, type RoamIntents, type RoamState } from '../src/game/stations/roam';

const GUIDES: Pattern[] = ['Spatula', 'Paddle', 'Knife', 'Short sword'];
const status = (patch: Partial<PieceStatus> = {}): PieceStatus => ({ worked: false, finished: false, decorativeGrip: true, ...patch });

describe('anvil rule', () => {
  const idle: AnvilIntents = {
    take: false, cut: false, cancel: false, face: false, digit: null, fine: false, dx: 0, dy: 0, alongPx: 0, acrossPx: 0,
    slideX: 0, slideZ: 0, tilting: false, angling: false, regrip: false, sight: false, rollNotches: 0, quarter: false,
    turn: 0, level: false, finish: false, decorate: false, guide: false, press: false, release: false,
  };
  const shape = forge.createStock(STOCK);
  const facts = (patch: Partial<AnvilFacts> = {}): AnvilFacts => ({
    dtS: 1 / 60, lengthM: .3, shape, anvil: ANVIL_GEOMETRY, grip: TANG_GRIP, status: status(), guide: null, guides: GUIDES,
    aimHalfWidthM: .011, hasSnapshot: true, plan: null, ...patch,
  });
  const start = (): AnvilState => newAnvil(newHammer(.3), restingHands);
  const run = (state: AnvilState, intents: Partial<AnvilIntents>, f: Partial<AnvilFacts> = {}) =>
    stepAnvil(state, { ...idle, ...intents }, facts(f));

  it('winds up while LMB is held and lands one blow at the released charge', () => {
    let state = run(start(), { press: true }).state;
    expect(state.hammer.phase).toBe('windup');
    for (let t = 0; t < HAMMERING.windUpS + .1; t += 1 / 60) state = run(state, {}).state;
    expect(state.hammer.charge01).toBe(1);
    state = run(state, { release: true }).state;
    expect(state.hammer.phase).toBe('down');
    const landed = run(state, {}, { dtS: HAMMERING.downswingS });
    const blows = landed.effects.filter((e) => e.type === 'strike');
    expect(blows).toEqual([{
      type: 'strike', energy01: 1,
      // Playtest S1: a blow that reaches the forge carries what the bar rests on.
      // Strike v2 phase B: and the die's yaw, so the forge spreads the metal by the contact patch.
      blow: {
        atM: state.hammer.aimM, rollRad: 0, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', die: { yawRad: 0 },
        rest: expect.objectContaining({ held: 'tang' }),
      },
    }]);
    expect(landed.state.lastHit).toBe(STRIKE_ENERGY_J.heavy);
    expect(run(landed.state, {}).effects).toEqual([]);
  });

  it('caps the charge at the chosen power limit', () => {
    let state = run(start(), { digit: 1, press: true }).state;
    expect(state.hammer.limit01).toBe(.2);
    for (let i = 0; i < 120; i++) state = run(state, {}).state;
    expect(state.hammer.charge01).toBe(.2);
    expect(run(start(), { digit: 3 }).state.hammer.limit01).toBe(1);
  });

  it('holds a blow back until the worker has a snapshot of the bar', () => {
    const down = run(run(start(), { press: true }).state, { release: true }).state;
    const out = run(down, {}, { dtS: HAMMERING.downswingS, hasSnapshot: false });
    expect(out.effects).toEqual([]);
    expect(out.state.lastHit).toBe(0);
    expect(out.state.hammer.phase).toBe('recoil');
  });

  it('Q squares the bar or turns it a quarter, and the wheel rolls it continuously', () => {
    const quarter = run(start(), { quarter: true }).state;
    expect(quarter.hands.rollTargetRad).toBeCloseTo(Math.PI / 2);
    const rolled = run(quarter, { rollNotches: 1.5 }).state;
    expect(rolled.hands.rollTargetRad).toBeCloseTo(Math.PI / 2 + 1.5 * Math.PI / 18);
    expect(run(rolled, { quarter: true }).state.hands.rollTargetRad).toBeCloseTo(Math.PI / 2);
    expect(run(rolled, { level: true }).state.hands.rollTargetRad).toBeCloseTo(Math.PI / 2);
  });

  it('cycles face, peen across the bar, peen along it with R, says which, and the blow carries the yaw', () => {
    const across = run(start(), { face: true });
    expect(across.state.hammer).toMatchObject({ kind: 'peen', yawRad: 0 });
    expect(across.effects).toEqual([{ type: 'remark', text: 'The cross-peen, across the bar: it draws.' }]);
    const along = run(across.state, { face: true });
    expect(along.state.hammer).toMatchObject({ kind: 'peen', yawRad: Math.PI / 2 });
    expect(along.effects).toEqual([{ type: 'remark', text: 'The cross-peen, along the bar: it spreads.' }]);
    const face = run(along.state, { face: true });
    expect(face.state.hammer).toMatchObject({ kind: 'face', yawRad: 0 });
    expect(face.effects).toEqual([{ type: 'remark', text: "The hammer's face." }]);
    // A blow with the peen along the bar tells the forge so.
    let state = run(along.state, { press: true }).state;
    for (let t = 0; t < HAMMERING.windUpS + .1; t += 1 / 60) state = run(state, {}).state;
    state = run(state, { release: true }).state;
    const strike = run(state, {}, { dtS: HAMMERING.downswingS }).effects.find((e) => e.type === 'strike');
    expect(strike).toMatchObject({ blow: { hammer: 'peen', die: { yawRad: Math.PI / 2 } } });
  });

  it('keeps the aim on the bar, clear of the tongs', () => {
    expect(run(start(), { alongPx: 1e6 }).state.hammer.aimM).toBeCloseTo(.3);
    expect(run(start(), { alongPx: -1e6 }).state.hammer.aimM).toBeCloseTo(.03);
    // Shift aims at a quarter of the speed.
    const fine = run(start(), { alongPx: 10, fine: true }).state.hammer.aimM - start().hammer.aimM;
    const coarse = run(start(), { alongPx: 10 }).state.hammer.aimM - start().hammer.aimM;
    expect(fine).toBeCloseTo(coarse / 4);
  });

  it('toggles the finish only with the hammer down, and the grip only when finished', () => {
    const on = run(start(), { finish: true });
    expect(on.effects).toEqual([
      { type: 'status', patch: { finished: true } },
      { type: 'remark', text: 'Finished. Keep shaping or press H to change the grip.' },
    ]);
    const off = run(start(), { finish: true }, { status: status({ finished: true }) });
    expect(off.effects[0]).toEqual({ type: 'status', patch: { finished: false } });
    const winding = run(start(), { press: true }).state;
    expect(run(winding, { finish: true }).effects).toEqual([]);

    expect(run(start(), { decorate: true }).effects).toEqual([]);
    expect(run(start(), { decorate: true }, { status: status({ finished: true }) }).effects).toEqual([
      { type: 'status', patch: { decorativeGrip: false } },
      { type: 'remark', text: 'Bare metal.' },
    ]);
  });

  it('keeps the cut begun on the hardy with its place in the bar, until that end falls', () => {
    const kerf = { atM: .2, depthM: .01 };
    expect(kerfUnder(kerf, .203)).toBe(kerf);
    expect(kerfUnder(kerf, .205)).toBeNull();
    // It goes with the bar off the anvil, and through a loss of focus.
    const cut = { ...start(), kerf };
    expect(run(cut, { take: true }).state.kerf).toBe(kerf);
    expect(releaseAnvil(cut).kerf).toBe(kerf);
    // The tang end breaks off: the cut is nearer the new end, or was in what fell.
    expect(rebaseKerf(kerf, .05)).toEqual({ atM: expect.closeTo(.15), depthM: .01 });
    expect(rebaseKerf(kerf, .2)).toBeNull();
    // The tip end breaks off past it, then with it.
    expect(run(cut, {}, { lengthM: .21 }).state.kerf).toBe(kerf);
    expect(run(cut, {}, { lengthM: .198 }).state.kerf).toBeNull();
  });

  it('cycles the guides in order and back to freehand', () => {
    const seen: (Pattern | null)[] = [];
    let guide: Pattern | null = null;
    for (let i = 0; i < 5; i++) {
      for (const effect of run(start(), { guide: true }, { guide }).effects) if (effect.type === 'guide') guide = effect.guide;
      seen.push(guide);
    }
    expect(seen).toEqual([...GUIDES, null]);
  });

  it('says which guide P brought and which the next press brings, round to Freehand', () => {
    const said: string[] = [];
    let guide: Pattern | null = null;
    for (let i = 0; i < 5; i++) {
      for (const effect of run(start(), { guide: true }, { guide }).effects) {
        if (effect.type === 'guide') guide = effect.guide;
        if (effect.type === 'remark') said.push(effect.text);
      }
    }
    expect(said).toEqual([
      'Guide: Spatula   ·   P next: Paddle',
      'Guide: Paddle   ·   P next: Knife',
      'Guide: Knife   ·   P next: Short sword',
      'Guide: Short sword   ·   P next: Freehand',
      'No guide: Freehand   ·   P next: Spatula',
    ]);
  });

  it('lifts the bar off and hands control back to roam', () => {
    const out = run({ ...start(), cut: { mode: 'Slope', depth: .4 } }, { take: true });
    expect(out.effects).toEqual([{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }]);
    expect(out.state.cut).toBeNull();
    expect(out.camera.anvilFocus).toBe(false);
  });

  it('lets go of a wind-up and a cut on release', () => {
    const winding = run(start(), { press: true }).state;
    const released = releaseAnvil({ ...winding, cut: { mode: 'Bevel', depth: .5 } });
    expect(released.hammer).toMatchObject({ phase: 'ready', charge01: 0 });
    expect(released.cut).toBeNull();
  });

  describe('cut editing', () => {
    const plan = { removed: 2e-6, lengthAfterM: .3 };

    it('C starts a Bevel at half depth and asks for a plan; C or RMB cancels it', () => {
      const out = run(start(), { cut: true });
      expect(out.state.cut).toEqual({ mode: 'Bevel', depth: .5 });
      expect(out.cut).toBe('plan');
      expect(out.effects).toEqual([{ type: 'remark', text: '' }]);
      expect(run(out.state, { cut: true }).state.cut).toBeNull();
      expect(run(out.state, { cancel: true }).state.cut).toBeNull();
      // Not while the hammer is up.
      expect(run(run(start(), { press: true }).state, { cut: true }).state.cut).toBeNull();
    });

    it('replans on a new mode, depth, aim or turn, and keeps the plan otherwise', () => {
      const editing = run(start(), { cut: true }).state;
      expect(run(editing, { digit: 2 })).toMatchObject({ cut: 'plan', state: { cut: { mode: 'Slope' } } });
      expect(run(editing, { digit: 3 }).state.cut!.mode).toBe('Trim');
      const deeper = run(editing, { dy: -10 });
      expect(deeper.cut).toBe('plan');
      expect(deeper.state.cut!.depth).toBeCloseTo(.53);
      expect(run(editing, { dy: -10, fine: true }).state.cut!.depth).toBeCloseTo(.5075);
      expect(run(editing, { dy: -1e6 }).state.cut!.depth).toBe(.975);
      expect(run(editing, { dx: 5 }).cut).toBe('plan');
      expect(run(editing, { turn: 1 }).cut).toBe('plan');
      expect(run(editing, { turn: 1 }).state.hands.rollTargetRad).toBeCloseTo(Math.PI / 2);
      expect(run(editing, {}, { plan }).cut).toBe('keep');
    });

    it('applies only the plan on screen, with a snapshot and the roll settled', () => {
      const editing = run(start(), { cut: true }).state;
      expect(run(editing, { press: true }, { plan: null }).cut).toBe('keep');
      expect(run(editing, { press: true }, { plan, hasSnapshot: false }).cut).toBe('keep');
      const turning = { ...editing, hands: { rollTargetRad: Math.PI / 2, rollRad: .5, hearthDrawM: 0 } };
      expect(run(turning, { press: true }, { plan }).cut).toBe('keep');
      const blocked = run(editing, { press: true }, { plan: { ...plan, blocked: 'Keep at least 16 cm' } });
      expect(blocked).toMatchObject({ cut: 'keep', effects: [{ type: 'remark', text: 'Keep at least 16 cm' }] });

      const applied = run({ ...editing, lastHit: 40 }, { press: true }, { plan: { ...plan, lengthAfterM: .2 } });
      expect(applied.cut).toBe('apply');
      expect(applied.effects).toEqual([{ type: 'remark', text: 'Bevel · 2.00 cm³ removed' }]);
      expect(applied.state).toMatchObject({ cut: null, lastHit: 0 });
      // The aim follows the shortened bar.
      expect(applied.state.hammer.aimM).toBeCloseTo(.2);
    });

    it('does not swing while a cut is being edited', () => {
      const editing = run(start(), { cut: true }).state;
      expect(run(editing, { press: true }).state.hammer.phase).toBe('ready');
    });
  });
});

describe('roam rule', () => {
  const idle: RoamIntents = {
    inspect: false, use: false, lookDx: 0, lookDy: 0, forward: 0, strafe: 0, pumpHeld: false, pumpPressed: false, lookCloser: false,
  };
  const bounds = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
  const facts = (patch: Partial<RoamFacts> = {}): RoamFacts => ({
    dtS: 1 / 60, location: 'held', lit: true, target: null, colliders: [], walkBounds: bounds, ...patch,
  });
  const start: RoamState = { player: { x: 0, z: 0, yaw: 0, pitch: 0 }, pumping: false };
  const run = (intents: Partial<RoamIntents>, f: Partial<RoamFacts> = {}, state = start) =>
    stepRoam(state, { ...idle, ...intents }, facts(f));

  it('looks with the mouse, clamps the pitch, and walks', () => {
    const out = run({ lookDx: 100, lookDy: 1e4, forward: 1 });
    expect(out.state.player.yaw).toBeCloseTo(-.22);
    expect(out.state.player.pitch).toBe(-1.45);
    expect(out.walkSpeed).toBeGreaterThan(1);
  });

  it('lights the hearth, then lays the bar in it', () => {
    expect(run({ use: true }, { lit: false, target: 'hearth' }).effects).toEqual([
      { type: 'ignite' }, { type: 'remark', key: 'lit', text: 'The kindling catches.' },
    ]);
    expect(run({ use: true }, { target: 'hearth' }).effects).toEqual([{ type: 'move', to: 'hearth' }]);
    expect(run({ use: true }, { target: null }).effects).toEqual([]);
  });

  it('laying the bar on the anvil hands over to the anvil without walking that frame', () => {
    const out = run({ use: true, forward: 1, lookDx: 50, pumpHeld: true, pumpPressed: true }, { target: 'anvil' });
    expect(out.effects).toEqual([{ type: 'move', to: 'anvil' }, { type: 'enter', station: 'anvil' }]);
    expect(out.state.player).toEqual(start.player);
    expect(out).toMatchObject({ walkSpeed: 0, camera: { anvilFocus: true } });
  });

  it('I inspects a held piece only', () => {
    expect(run({ inspect: true }).effects).toEqual([{ type: 'remark', text: '' }, { type: 'enter', station: 'inspect' }]);
    expect(run({ inspect: true }, { location: 'rack' }).effects).toEqual([]);
  });

  it('latches the bellows on a press and holds while LMB stays down', () => {
    expect(run({ pumpHeld: true }, { target: 'bellows' }).state.pumping).toBe(false);
    const pumping = run({ pumpHeld: true, pumpPressed: true }, { target: 'bellows' }).state;
    expect(pumping.pumping).toBe(true);
    expect(run({ pumpHeld: true }, { target: 'bellows' }, pumping).state.pumping).toBe(true);
    expect(run({}, { target: 'bellows' }, pumping).state.pumping).toBe(false);
    // The hearth pumps only with the bar in it.
    expect(run({ pumpHeld: true, pumpPressed: true }, { target: 'hearth', location: 'held' }).state.pumping).toBe(false);
    expect(run({ pumpHeld: true, pumpPressed: true }, { target: 'hearth', location: 'hearth' }).state.pumping).toBe(true);
  });

  it('leans in to watch the coals only with the bar in them', () => {
    expect(run({ lookCloser: true }, { target: 'hearth', location: 'hearth' }).camera.watchHearth).toBe(true);
    expect(run({ lookCloser: true }, { target: 'hearth', location: 'held' }).camera.watchHearth).toBe(false);
  });
});

describe('inspect rule', () => {
  it('starts flat for a finished piece, from the tongs otherwise', () => {
    expect(inspectStart(true, 2).roll).toBe(-1.32);
    expect(inspectStart(false, 1).roll).toBeCloseTo(.36);
  });

  it('rotates with the mouse and returns with I or E', () => {
    expect(stepInspect({ roll: 0 }, { leave: false, dx: 10, dy: 5 }).state.roll).toBeCloseTo(.135);
    expect(stepInspect({ roll: 0 }, { leave: true, dx: 10, dy: 5 })).toEqual({
      state: { roll: 0 }, effects: [{ type: 'enter', station: 'roam' }],
    });
  });
});

describe('narration', () => {
  const hot = { burning: false, maxSurfaceK: 1200 };
  it('never finishes a piece itself: the quench does, with its verdict (review C8)', () => {
    const cold = { burning: false, maxSurfaceK: 400 };
    expect(narrate(cold, 'tub')).toEqual([]);
    expect(narrate(cold, 'oil')).toEqual([]);
  });

  it('warns about burning on a cooldown', () => {
    expect(narrate({ ...hot, burning: true }, 'hearth')).toEqual([
      { type: 'remark', key: 'burning', everyS: 12, text: 'White sparks leap from the coals — the iron is burning!' },
    ]);
  });

  it('warns a few sparks before burning, and of coarsening grain before that (replay fix B1)', () => {
    const near = { ...hot, maxSurfaceK: 1545, marginK: -15 };
    expect(narrate(near, 'hearth')).toEqual([
      { type: 'remark', key: 'nearBurn', everyS: 10, text: 'A few bright sparks fly — pull it out.' },
    ]);
    expect(narrate(near, 'held').map((e) => e.type === 'remark' && e.key)).toEqual(['nearBurn']);
    expect(narrate({ ...near, marginK: -20 }, 'hearth')).toEqual([]);
    const coarse = { ...hot, maxSurfaceK: 1450, marginK: -110, growingGrain: 2.2 };
    expect(narrate(coarse, 'hearth')).toEqual([
      { type: 'remark', key: 'coarseGrain', everyS: 20, text: 'Too hot to forge well — the grain is coarsening.' },
    ]);
    expect(narrate({ ...coarse, growingGrain: 2 }, 'hearth')).toEqual([]);
    // One warning at a time, the most urgent: burning, then the sparks, then the grain.
    expect(narrate({ ...coarse, marginK: -10 }, 'hearth').map((e) => e.type === 'remark' && e.key)).toEqual(['nearBurn']);
    expect(narrate({ ...coarse, marginK: 5, burning: true }, 'hearth').map((e) => e.type === 'remark' && e.key)).toEqual(['burning']);
  });

  it('warns ahead of a bar heading fast for its burn point, as far as the bed allows (replay fix B1)', () => {
    const keys = (facts: HeatFacts, at: PieceLocation = 'hearth') =>
      narrate(facts, at).map((e) => e.type === 'remark' && e.key);
    // 300 K short, rising 101 K/s: it would pass the burn point within the 3 s lookahead.
    const rising = { ...hot, maxSurfaceK: 1260, marginK: -300, riseKps: 101, bedMarginK: 120 };
    expect(SPARKS_LOOKAHEAD_S).toBe(3);
    expect(keys(rising)).toEqual(['nearBurn']);
    expect(keys({ ...rising, riseKps: 99 })).toEqual([]);
    // A bed below the burn point cannot take the bar past it, however fast it rises.
    expect(keys({ ...rising, bedMarginK: -5 })).toEqual([]);
    expect(keys({ ...rising, bedMarginK: undefined })).toEqual(['nearBurn']);
    // Only the fire heats it: out of the coals the last rise does not count.
    expect(keys(rising, 'held')).toEqual([]);
    expect(keys({ ...rising, riseKps: undefined })).toEqual([]);
  });

  it('smooths the rise of the hottest surface over about a second of sim time', () => {
    let rise = followRise(null, 1, 100, 1000);
    expect(rise.riseKps).toBe(0);
    // Same tick read again: nothing changes.
    expect(followRise(rise, 1, 100, 1200)).toBe(rise);
    // A steady 100 K/s settles to 100 K/s within a few seconds, whatever the spacing of the reads.
    for (let tick = 101; tick <= 300; tick += 1 + (tick % 3)) rise = followRise(rise, 1, tick, 1000 + (tick - 100) * 5);
    expect(rise.riseKps).toBeCloseTo(100, 0);
    // After one second it has come most of the way (1 − 1/e).
    let fresh = followRise(null, 1, 0, 1000);
    for (let tick = 1; tick <= 20; tick++) fresh = followRise(fresh, 1, tick, 1000 + tick * 5);
    expect(fresh.riseKps).toBeGreaterThan(60);
    expect(fresh.riseKps).toBeLessThan(70);
    // A new bar starts over.
    expect(followRise(rise, 2, 400, 300).riseKps).toBe(0);
  });

  it('a bar that has cooled from finishing the U1 way keeps its finish and reads as bare metal', () => {
    const watch = newQuenchWatch({ hardening: false, late: new Uint8Array(1), thickEnd: false, hotEnough: false, wentInK: 0 });
    const now = { hottestK: 400, hardestHRC: 10, settledHRC: 10, lateSoftM: 0, settled: true };
    const steel = { ac1K: 1000, msK: 724, noseK: 820 };
    const [patch] = stepQuench(watch, now, { maxSurfaceK: 400, status: status({ worked: true }), inHand: false }, steel).effects;
    const after = { ...status({ worked: true }), ...(patch as Extract<typeof patch, { type: 'status' }>).patch };
    expect(resultLine('oil', after, .3)).toBe('Finished  ·  30.0 cm  ·  Bare metal');
  });

  it('shows the result line for a finished piece in hand or in the tub', () => {
    expect(resultLine('held', status({ finished: true }), .3141)).toBe('Finished  ·  31.4 cm  ·  Wood and brass');
    expect(resultLine('tub', status({ finished: true, decorativeGrip: false }), .3)).toBe('Finished  ·  30.0 cm  ·  Bare metal');
    expect(resultLine('anvil', status({ finished: true }), .3)).toBeNull();
    expect(resultLine('held', status(), .3)).toBeNull();
  });

  it('the result line keeps the hardness, so the verdict of the quench can be read again (round 3)', () => {
    const done = status({ finished: true, decorativeGrip: false });
    expect(resultLine('held', done, .3, 63.6)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  about 64 HRC');
    expect(resultLine('oil', done, .3, 44.2)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  about 44 HRC');
    expect(resultLine('tub', done, .3, 12)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  soft');
    expect(resultLine('anvil', done, .3, 63.6)).toBeNull();
  });
});
