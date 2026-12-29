/** M1 handling: the pose resolver, the hands, the anvil rule's handling and the frame-rate replay (docs/12). */
import { describe, expect, it } from 'vitest';
import type { Pattern } from '../src/contracts/billet';
import { BILLET, IMMERSION_FROM, STOCK, STRIKE_ENERGY_J } from '../src/contracts/constants';
import { createKeys } from '../src/core/input';
import { createHands } from '../src/core/stations/hands';
import { createWorkpieceStore } from '../src/core/workpiece';
import { extentAlong } from '../src/forge/bench';
import { planCut } from '../src/forge/cut';
import { STRIKE } from '../src/forge/tuning';
import type { BarPose } from '../src/contracts/handling';
import type { Grip, PieceStatus } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { BRIDGE_GAP_M, newContact, solveContact, STRIKE_CONTACT_M, strikeMovesMetal, strikeSupport, supportKind } from '../src/game/contact';
import { DISCARD_ASK, DISCARD_CONFIRM_S, discardPrompt, stepDiscard } from '../src/game/discard';
import { maxBiteM, TANG_GRIP } from '../src/game/grip';
import { HAMMERING, newHammer } from '../src/game/hammering';
import {
  fitHearthDraw, HEARTH_HELD_M, HEARTH_MIN_DEPTH_M, hearthDrawFor, hearthRigDrawM, isSquareRoll, JAW_CLEAR_M, lengthInFireM, maxHearthDrawM, quarterTurnsOf,
  restingHands, rollBy, settleRoll, slideInHearth, snapQuarter,
} from '../src/game/hands';
import { ANVIL_HOME, canHold, REACH, resolvePose, strain, type PoseContext } from '../src/game/pose';
import { placementFor } from '../src/game/session';
import type { StationEffect } from '../src/contracts/station';
import {
  CUT_NEEDS_TANG, HANDLING, holdsRoll, newAnvil, releaseAnvil, SLIDE_OFF_REMARK, stationAt, stepAnvil, SUPPORT_REMARK,
  type AnvilFacts, type AnvilIntents, type AnvilState,
} from '../src/game/stations/anvil';
import { ANVIL_GEOMETRY, BAR_POSES } from '../src/world/layout';

const stock = forge.createStock(STOCK);
/** A drawn-out bar: half as long again. */
const long = (() => {
  const s = forge.createStock(STOCK);
  for (let i = 0; i < BILLET.stations; i++) s.ds[i] = s.ds[i]! * 1.6;
  return s;
})();
const ctx = (patch: Partial<PoseContext> = {}): PoseContext =>
  ({ shape: stock, grip: TANG_GRIP, rollRad: 0, anvil: ANVIL_GEOMETRY, ...patch });
const zero: BarPose = { x: 0, z: 0, tiltRad: 0 };

describe('pose resolver', () => {
  it('starts where the anvil anchor always put the bar', () => {
    expect(ANVIL_HOME.x).toBeCloseTo(BAR_POSES.anvil.tang[0] - ANVIL_GEOMETRY.origin[0], 12);
    expect(BAR_POSES.anvil.tang[2]).toBeCloseTo(ANVIL_GEOMETRY.origin[2], 12);
    expect(canHold(ANVIL_HOME, ctx())).toBe(true);
  });

  it('clamps every axis to reach', () => {
    const far = resolvePose(ANVIL_HOME, { x: 9, z: 9, tiltRad: 9 }, ctx());
    expect(far.x).toBe(REACH.x[1]);
    expect(far.z).toBe(REACH.z[1]);
    expect(far.tiltRad).toBeLessThanOrEqual(REACH.tiltRad[1]);
    const near = resolvePose(ANVIL_HOME, { x: -9, z: -9, tiltRad: -9 }, ctx());
    expect(near).toMatchObject({ x: REACH.x[0], z: REACH.z[0] });
  });

  it('stops a tilt at the height the tong end can hold, and keeps the last holdable pose', () => {
    const limited = resolvePose(ANVIL_HOME, { ...zero, tiltRad: REACH.tiltRad[1] }, ctx({ shape: long }));
    expect(limited.tiltRad).toBeLessThan(REACH.tiltRad[1]);
    expect(limited.tiltRad).toBeGreaterThan(.15);
    const { heldY } = solveContact(long, TANG_GRIP, limited, 0, ANVIL_GEOMETRY);
    expect(heldY).toBeLessThanOrEqual(REACH.heldY[1] + 1e-9);
    expect(heldY).toBeGreaterThan(REACH.heldY[1] - 1e-4);
    // Asking for more keeps it there.
    const more = resolvePose(limited, { ...zero, tiltRad: .05 }, ctx({ shape: long }));
    expect(more.tiltRad - limited.tiltRad).toBeGreaterThanOrEqual(0);
    expect(more.tiltRad - limited.tiltRad).toBeLessThan(1e-5);
    expect(canHold(more, ctx({ shape: long }))).toBe(true);
    // The stock bar is short enough to reach the full tilt.
    expect(resolvePose(ANVIL_HOME, { ...zero, tiltRad: REACH.tiltRad[1] }, ctx()).tiltRad).toBe(REACH.tiltRad[1]);
  });

  it('reaches the same boundary in one step or in many', () => {
    const once = resolvePose(ANVIL_HOME, { ...zero, tiltRad: .25 }, ctx({ shape: long }));
    let many = { ...ANVIL_HOME };
    for (let n = 0; n < 250; n++) many = resolvePose(many, { ...zero, tiltRad: .001 }, ctx({ shape: long }));
    expect(many.tiltRad).toBeCloseTo(once.tiltRad, 5);
  });

  it('lets a pose that can no longer be held move only toward being held', () => {
    // A strike lengthened the bar under a steep tilt: now out of hold.
    const steep = { ...ANVIL_HOME, tiltRad: .25 };
    expect(strain(steep, ctx({ shape: long }))).toBeGreaterThan(0);
    expect(resolvePose(steep, { ...zero, tiltRad: .01 }, ctx({ shape: long })).tiltRad).toBe(.25);
    expect(resolvePose(steep, { ...zero, tiltRad: -.01 }, ctx({ shape: long })).tiltRad).toBeCloseTo(.24, 9);
  });
});

describe('hands', () => {
  it('rolls continuously; Q squares, then turns a quarter', () => {
    const rolled = rollBy(restingHands, .3);
    expect(isSquareRoll(rolled.rollTargetRad)).toBe(false);
    const squared = snapQuarter(rolled);
    expect(squared.rollTargetRad).toBe(0);
    expect(snapQuarter(squared).rollTargetRad).toBeCloseTo(Math.PI / 2, 12);
    expect(quarterTurnsOf(rollBy(restingHands, Math.PI + .01))).toBe(2);
  });

  it('eases the shown roll the same way at any frame rate', () => {
    const target = rollBy(restingHands, 1);
    const ease = (hz: number) => {
      let h = target;
      for (let n = 0; n < hz / 2; n++) h = settleRoll(h, 1 / hz);
      return h.rollRad;
    };
    expect(ease(30)).toBeCloseTo(ease(144), 9);
    expect(ease(60)).toBeCloseTo(1 - Math.exp(-9), 9);
  });

  it('draws the bar back in the hearth within reach of the coals', () => {
    const max = maxHearthDrawM(.3);
    expect(max).toBeCloseTo(.3 - .105 - .03, 12);
    expect(slideInHearth(restingHands, 1, .3).hearthDrawM).toBe(max);
    expect(slideInHearth(restingHands, -1, .3).hearthDrawM).toBe(0);
    expect(maxHearthDrawM(.3, .05)).toBeCloseTo(max - .05, 12);
  });
});

describe('hearth and grip coverage', () => {
  it('drawing the bar back shrinks the heated span from the free end, for either grip', () => {
    const deep = placementFor('hearth', 0, TANG_GRIP, .3);
    const back = placementFor('hearth', 0, TANG_GRIP, .3, .1);
    expect(deep.from01).toBeCloseTo(.35, 12);
    expect(back.from01).toBeCloseTo(.35 + .1 / .3, 12);
    const tip = placementFor('hearth', 0, { end: 'tip', fromEndM: 0 }, .3, .1);
    expect(tip).toMatchObject({ from01: 0 });
    expect(tip.to01).toBeCloseTo(1 - back.from01, 12);
    // Never less than 3 cm in the fire.
    expect(placementFor('hearth', 0, TANG_GRIP, .3, 1).from01).toBeCloseTo(1 - .03 / .3, 12);
  });

  it('the part behind the bite never counts as free', () => {
    const bite: Grip = { end: 'tang', fromEndM: .05 };
    expect(placementFor('hearth', 0, bite, .3).from01).toBeCloseTo(.35 + .05 / .3, 12);
    expect(placementFor('anvil', 0, bite, .3).from01).toBeCloseTo(.2 + .05 / .3, 12);
    // Round 6 F5: 25 cm free of the bite is shorter than stock, so three tenths of that stay out of the tub, not 9 cm.
    expect(placementFor('tub', 0, bite, .3).from01).toBeCloseTo((.05 + .3 * .25) / .3, 12);
    expect(placementFor('held', 0, bite, .3)).toMatchObject({ medium: 'air', from01: 0, to01: 1 });
  });
});

describe('hearth draw: one depth for the heat and the drawn bar (review #8)', () => {
  it('rests where the hearth anchor always put the bar', () => {
    expect(HEARTH_HELD_M).toBeCloseTo(IMMERSION_FROM.hearth * STOCK.lengthM, 12);
  });

  it('the heat uses exactly the draw the rig draws, including a short bar held far up', () => {
    for (const [lengthM, biteM, drawM] of [
      [.3, 0, .05], [.3, .05, 1], [.16, .064, 0], [.16, .064, .02], [.2, 0, .04], [.08, .03, 0],
    ]) {
      const rig = hearthRigDrawM(drawM!, lengthM!, biteM!);
      const placed = placementFor('hearth', 0, { end: 'tang', fromEndM: biteM! }, lengthM!, drawM!);
      // The heated span starts where the rig puts the hearth's mouth on the bar: the anchor rests the bar
      // HEARTH_HELD_M past the bite out of the coals, and the rig draws it from there.
      expect(placed.from01 * lengthM!).toBeCloseTo(HEARTH_HELD_M + biteM! + rig, 12);
      // And always keeps at least 3 cm in the coals.
      expect((1 - placed.from01) * lengthM!).toBeGreaterThanOrEqual(HEARTH_MIN_DEPTH_M - 1e-12);
    }
    // docs/18 H2: 16 cm held 6.4 cm up keeps half its free 9.6 cm out, so the rig sets it 5.7 cm deeper than the
    // anchor's rest, and 4.8 cm goes into the coals (it was 3 cm: the rest of a stock bar's 10.5 cm stand-off).
    expect(hearthRigDrawM(0, .16, .064)).toBeCloseTo(.048 - .105, 12);
    expect(lengthInFireM(0, .16, .064)).toBeCloseTo(.048, 12);
    // 8 cm held 3 cm up: even the jaws' 3.5 cm would leave less than 3 cm in, so it goes deeper still.
    expect(hearthDrawFor(0, .08, .03)).toBeCloseTo(.08 - JAW_CLEAR_M - .03 - .03, 12);
    expect(hearthDrawFor(0, .08, .03)).toBeLessThan(0);
    expect(lengthInFireM(0, .08, .03)).toBeCloseTo(HEARTH_MIN_DEPTH_M, 12);
  });

  it('a stored draw is brought back within reach when the bar shortens or the bite grows', () => {
    const drawn = slideInHearth(restingHands, 1, .3);
    expect(drawn.hearthDrawM).toBeCloseTo(.165, 12);
    // docs/18 H2: a 20 cm bar keeps 10 cm out of the coals, not 10.5, so it draws back 7 cm.
    expect(fitHearthDraw(drawn, .2, 0).hearthDrawM).toBeCloseTo(.07, 12);
    expect(fitHearthDraw(drawn, .3, .05).hearthDrawM).toBeCloseTo(.115, 12);
    expect(fitHearthDraw(drawn, .3, 0)).toBe(drawn);
    const hands = createHands();
    hands.state = drawn;
    hands.fit(.08, .03);
    expect(hands.state.hearthDrawM).toBe(0);
  });
});

describe('keys: a tap shorter than a frame still counts (review #10)', () => {
  it('a key pressed and let go between two frames is down for the next frame, then up', () => {
    const keys = createKeys();
    keys.press('KeyG');
    keys.lift('KeyG');
    expect(keys.held('KeyG')).toBe(false);
    expect(keys.down('KeyG')).toBe(true);
    keys.endFrame();
    expect(keys.down('KeyG')).toBe(false);
    // Held across frames, it stays down.
    keys.press('KeyG');
    keys.endFrame();
    expect(keys.down('KeyG')).toBe(true);
  });

  it('so a G tap at 20 Hz takes the other end', () => {
    // The controller reads G as down for the one frame after the tap, then up.
    const first = run(start(), { regrip: true }, { dtS: 1 / 20 });
    const second = run(first.state, { regrip: false }, { dtS: 1 / 20 });
    expect(second.effects[0]).toEqual({ type: 'grip', grip: { end: 'tip', fromEndM: 0 } });
  });
});

describe('discard', () => {
  it('asks once, then discards on a second press within the window', () => {
    const first = stepDiscard(null, true, 10);
    expect(first.effects).toEqual([]);
    expect(first.state).toBe(10 + DISCARD_CONFIRM_S);
    expect(stepDiscard(first.state, false, 11).state).toBe(first.state);
    expect(stepDiscard(first.state, true, 10 + DISCARD_CONFIRM_S - .01).effects).toEqual([{ type: 'freshStock' }]);
    const late = stepDiscard(first.state, true, 10 + DISCARD_CONFIRM_S + .01);
    expect(late.effects).toEqual([]);
    expect(late.state).toBe(10 + DISCARD_CONFIRM_S + .01 + DISCARD_CONFIRM_S);
    expect(stepDiscard(first.state, false, 20).state).toBeNull();
  });

  it('puts the second press in the prompt, in place of the station hints, for exactly as long as it is asked for', () => {
    const first = stepDiscard(null, true, 10);
    expect(discardPrompt(null, 10)).toBeNull();
    expect(discardPrompt(first.state, 10)).toBe(DISCARD_ASK);
    expect(discardPrompt(first.state, 10 + DISCARD_CONFIRM_S)).toBe(DISCARD_ASK);
    expect(discardPrompt(first.state, 10 + DISCARD_CONFIRM_S + .01)).toBeNull();
    // The confirming press disarms it: no ask is left on screen after the scrap.
    expect(discardPrompt(stepDiscard(first.state, true, 11).state, 11)).toBeNull();
  });
});

// ------------------------------------------------------------------ the anvil rule

const status: PieceStatus = { worked: false, finished: false, decorativeGrip: true };
const GUIDES: Pattern[] = ['Spatula', 'Paddle', 'Knife', 'Short sword'];
const idle: AnvilIntents = {
  take: false, cut: false, cancel: false, face: false, digit: null, fine: false, dx: 0, dy: 0, alongPx: 0, acrossPx: 0,
  slideX: 0, slideZ: 0, tilting: false, angling: false, regrip: false, sight: false, rollNotches: 0, quarter: false,
  turn: 0, level: false, finish: false, decorate: false, guide: false, press: false, release: false,
};
const facts = (patch: Partial<AnvilFacts> = {}): AnvilFacts => ({
  dtS: 1 / 60, lengthM: .3, shape: stock, anvil: ANVIL_GEOMETRY, grip: TANG_GRIP, status, guide: null, guides: GUIDES,
  aimHalfWidthM: .011, hasSnapshot: true, plan: null, ...patch,
});
const start = (): AnvilState => newAnvil(newHammer(.3), restingHands);
const run = (state: AnvilState, intents: Partial<AnvilIntents>, f: Partial<AnvilFacts> = {}) =>
  stepAnvil(state, { ...idle, ...intents }, facts(f));

describe('anvil rule: handling', () => {
  it('slides, pushes and tilts the bar; Shift is slower', () => {
    const moved = run(start(), { slideX: -1, slideZ: 1 }, { dtS: .1 }).state.pose;
    expect(moved.x).toBeCloseTo(ANVIL_HOME.x - HANDLING.slideXMps * .1, 12);
    expect(moved.z).toBeCloseTo(HANDLING.slideZMps * .1, 12);
    const fine = run(start(), { slideX: -1, fine: true }, { dtS: .1 }).state.pose;
    expect(fine.x).toBeCloseTo(ANVIL_HOME.x - HANDLING.slideXMps * .1 * HANDLING.fine, 12);
    const tilted = run(start(), { tilting: true, dy: -20 }).state;
    expect(tilted.pose.tiltRad).toBeCloseTo(20 * HANDLING.tiltRadPerPx, 12);
    // While RMB tilts, the mouse does not move the aim.
    expect(tilted.hammer.aimM).toBe(start().hammer.aimM);
  });

  it('aims along and across; Z angles the hammer; X levels everything', () => {
    const aimed = run(start(), { alongPx: 20, acrossPx: 10 }).state;
    expect(aimed.hammer.aimM).toBeGreaterThan(start().hammer.aimM);
    expect(aimed.hammer.acrossM).toBeCloseTo(10 * .0005, 12);
    expect(run(start(), { acrossPx: 1e6 }).state.hammer.acrossM).toBe(.011);
    const angled = run(start(), { angling: true, dx: 50 }).state;
    expect(angled.hammer.tiltRad).toBeCloseTo(50 * HANDLING.hammerRadPerPx, 12);
    expect(angled.hammer.aimM).toBe(start().hammer.aimM);
    const askew = { ...angled, pose: { ...angled.pose, tiltRad: .1 }, hands: rollBy(angled.hands, .4) };
    const level = run(askew, { level: true }).state;
    expect(level.pose.tiltRad).toBe(0);
    expect(level.hammer.tiltRad).toBe(0);
    expect(level.hands.rollTargetRad).toBe(0);
  });

  it('the tip grip reverses the aim along the bar', () => {
    const tip: Grip = { end: 'tip', fromEndM: 0 };
    expect(run(start(), { alongPx: 20 }, { grip: tip }).state.hammer.aimM).toBeLessThan(start().hammer.aimM);
  });

  it('G tapped takes the other end; G held with the mouse slides the tongs up the bar', () => {
    const holding = run(start(), { regrip: true }).state;
    expect(holding.regrip).toEqual({ travelPx: 0, pendingAlongPx: 0 });
    const swapped = run(holding, {});
    // The aim keeps to the same metal, now by the jaws over the step: the tap sets it on the face (docs/18 U1).
    expect(swapped.effects).toEqual([
      { type: 'grip', grip: { end: 'tip', fromEndM: 0 } },
      { type: 'remark', text: 'You take the tip end in the tongs and set it back on the face.' },
    ]);
    expect(swapped.state.regrip).toBeNull();

    let state = run(start(), { regrip: true, dx: 10, alongPx: 10 }).state;
    const slid = run(state, { regrip: true, dx: 40, alongPx: 40 });
    expect(slid.effects).toEqual([{ type: 'grip', grip: { end: 'tang', fromEndM: 40 * HANDLING.biteMPerPx } }]);
    state = run(slid.state, {}, { grip: { end: 'tang', fromEndM: .02 } }).state;
    expect(state.regrip).toBeNull();
    // A slide is not a tap: no swap on release.
    expect(run(slid.state, {}).effects).toEqual([]);
    const far = run(run(start(), { regrip: true, dx: 10 }).state, { regrip: true, dx: 1e5, alongPx: 1e5 });
    expect(far.effects).toEqual([{ type: 'grip', grip: { end: 'tang', fromEndM: maxBiteM(.3) } }]);
  });

  it('locks the pose, roll and aim from release to impact', () => {
    const down = run(run(start(), { press: true }).state, { release: true }).state;
    expect(down.hammer.phase).toBe('down');
    const held = run(down, { slideX: 1, rollNotches: 3, alongPx: 50, tilting: true, dy: -40 }, { dtS: .01 }).state;
    expect(held.pose).toEqual(down.pose);
    expect(held.hands).toEqual(down.hands);
    expect(held.hammer.aimM).toBe(down.hammer.aimM);
  });

  it('the shown roll holds still from release to impact, though it was still easing (review #12)', () => {
    // Released mid-ease: the target is a notch on, the shown roll not yet there.
    const easing = { ...start(), hands: { ...rollBy(restingHands, .3), rollRad: .1 } };
    const down = run(run(easing, { press: true }).state, { release: true }).state;
    expect(holdsRoll(down)).toBe(true);
    const hands = createHands();
    hands.state = down.hands;
    hands.still = holdsRoll(down);
    hands.settle(.05);
    expect(hands.state.rollRad).toBe(.1);
    // Once the hammer is back up the roll eases on.
    expect(holdsRoll(easing)).toBe(false);
    hands.still = false;
    hands.settle(.05);
    expect(hands.state.rollRad).toBeGreaterThan(.1);
  });

  it('a Q or X pressed while the hammer comes down turns the bar once the blow has landed (r3 item 2)', () => {
    // A key's press lasts one frame. Pressed right after the release, it used to be dropped with the locked hands:
    // the playtest harness's `click` then `key q` landed inside the 90 ms downswing every time.
    const down = run(run(start(), { press: true }).state, { release: true }).state;
    expect(down.hammer.phase).toBe('down');
    let s = run(down, { quarter: true }, { dtS: .01 }).state;
    expect(s.hands).toEqual(down.hands);
    let blow: StationEffect | undefined;
    for (let frame = 0; frame < 30 && s.hammer.phase === 'down'; frame++) {
      const step = run(s, {}, { dtS: .01 });
      blow ??= step.effects.find(e => e.type === 'strike');
      s = step.state;
    }
    // The blow lands on the roll as shown at the release; the turn comes after it.
    expect(blow).toMatchObject({ blow: { rollRad: 0 } });
    expect(s.hands.rollTargetRad).toBe(0);
    s = run(s, {}).state;
    expect(s.hands.rollTargetRad).toBeCloseTo(Math.PI / 2, 12);
    expect(s.queued).toEqual([]);

    // Two presses are two turns, and in order: off square, Q squares and X levels; X then Q levels, then turns.
    const askew = { ...start(), hands: rollBy(restingHands, .4), pose: { ...start().pose, tiltRad: .1 } };
    const swinging = run(run(askew, { press: true }).state, { release: true }).state;
    const queue = (keys: Partial<AnvilIntents>[]) => {
      let q = swinging;
      for (const k of keys) q = run(q, k, { dtS: .001 }).state;
      expect(q.hammer.phase).toBe('down');
      while (q.hammer.phase === 'down') q = run(q, {}, { dtS: .01 }).state;
      return run(q, {}).state;
    };
    expect(queue([{ quarter: true }, { quarter: true }]).hands.rollTargetRad).toBeCloseTo(Math.PI / 2, 12);
    const xThenQ = queue([{ level: true }, { quarter: true }]);
    expect(xThenQ.hands.rollTargetRad).toBeCloseTo(Math.PI / 2, 12);
    expect(xThenQ.pose.tiltRad).toBe(0);
    // E leaves the anvil with nothing waiting.
    expect(run(run(swinging, { quarter: true }).state, { take: true }).state.queued).toEqual([]);
  });

  it('Esc or a lost focus in the downswing drops a queued Q: nothing turns the bar on the way back (round 3b item 3)', () => {
    const down = run(run(start(), { press: true }).state, { release: true }).state;
    const waiting = run(down, { quarter: true }, { dtS: .001 }).state;
    expect(waiting.queued).toEqual(['quarter']);
    const released = releaseAnvil(waiting);
    expect(released.queued).toEqual([]);
    // Back at the anvil, the first frame turns nothing: no key was pressed.
    expect(run(released, {}).state.hands.rollTargetRad).toBe(waiting.hands.rollTargetRad);
  });

  it('P in the downswing shows the guide at once, and leaves the blow alone (round 3b item 4)', () => {
    const down = run(run(start(), { press: true }).state, { release: true }).state;
    const step = run(down, { guide: true }, { dtS: .001 });
    expect(step.effects).toContainEqual({ type: 'guide', guide: GUIDES[0] });
    expect(step.effects.some((e) => e.type === 'remark')).toBe(true);
    expect(step.state.hammer.phase).toBe('down');
    expect(step.state.pose).toEqual(down.pose);
    expect(step.state.hands).toEqual(down.hands);
  });
});

describe('anvil rule: cuts and the grip', () => {
  it('refuses to open the cut editor while the tongs hold the tip (review #6)', () => {
    const out = run(start(), { cut: true }, { grip: { end: 'tip', fromEndM: 0 } });
    expect(out.state.cut).toBeNull();
    expect(out.cut).toBe('keep');
    expect(out.effects).toEqual([{ type: 'remark', text: CUT_NEEDS_TANG }]);
    // Held by the tang, C opens it as before.
    expect(run(start(), { cut: true }).state.cut).not.toBeNull();
  });

  it('G then C in one frame opens the cut from the tang end, not "take the tang end" (docs/16 U2)', () => {
    // G was tapped while the tip was held; its release and C land in the same frame.
    const tapped = run(start(), { regrip: true }, { grip: { end: 'tip', fromEndM: 0 } }).state;
    const out = run(tapped, { cut: true }, { grip: { end: 'tip', fromEndM: 0 } });
    expect(out.effects).not.toContainEqual({ type: 'remark', text: CUT_NEEDS_TANG });
    expect(out.effects.slice(0, 2)).toEqual([
      { type: 'grip', grip: { end: 'tang', fromEndM: 0 } },
      { type: 'remark', text: 'You take the tang end in the tongs.' },
    ]);
    expect(out.state.cut).not.toBeNull();
    expect(out.cut).toBe('plan');
    expect(out.state.regrip).toBeNull();
    // The other way round: G then C while the tang was held takes the tip, and the cut is refused for it.
    const toTip = run(run(start(), { regrip: true }).state, { cut: true });
    expect(toTip.effects).toEqual([
      { type: 'grip', grip: { end: 'tip', fromEndM: 0 } },
      { type: 'remark', text: 'You take the tip end in the tongs and set it back on the face.' },
      { type: 'remark', text: CUT_NEEDS_TANG },
    ]);
    expect(toTip.state.cut).toBeNull();
  });

  it('any removal slides the tongs back so the bite fits the shorter bar: the store keeps it (review #7)', () => {
    const store = createWorkpieceStore();
    store.setGrip({ end: 'tang', fromEndM: .12 });
    const heard: string[] = [];
    store.subscribe((change) => heard.push(`${change}:${store.piece().grip.fromEndM.toFixed(4)}`));
    // A trim to 16.25 cm, as the anvil cut or a saw would leave it.
    const plan = planCut(store.piece().shape, 'Trim', .1625, 0, .5);
    expect(plan.blocked).toBeUndefined();
    store.remove(plan.shape, plan.source, plan.slots);
    const length = forge.lengthM(store.piece().shape);
    expect(length).toBeLessThan(.3 * .6);
    expect(store.piece().grip).toEqual({ end: 'tang', fromEndM: maxBiteM(length) });
    // Clamped before the shape change is heard, and the grip change follows.
    const bite = maxBiteM(length).toFixed(4);
    expect(heard.slice(-2)).toEqual([`shape:${bite}`, `grip:${bite}`]);
    // A bite that still fits is left alone, and no grip change is heard.
    const fits = createWorkpieceStore();
    fits.setGrip({ end: 'tip', fromEndM: .03 });
    const quiet: string[] = [];
    fits.subscribe((change) => quiet.push(change));
    const cut = planCut(fits.piece().shape, 'Trim', .25, 0, .5);
    fits.remove(cut.shape, cut.source, cut.slots);
    expect(fits.piece().grip).toEqual({ end: 'tip', fromEndM: .03 });
    expect(quiet).not.toContain('grip');
  });
});

describe('anvil rule: blows use the pose as shown', () => {
  const blow = (state: AnvilState, f: Partial<AnvilFacts> = {}) => {
    let s = run(state, { press: true }, f).state;
    for (let t = 0; t < HAMMERING.windUpS + .05; t += 1 / 60) s = run(s, {}, f).state;
    s = run(s, { release: true }, f).state;
    return run(s, {}, { ...f, dtS: HAMMERING.downswingS });
  };
  const hot = (k: number) => ({
    surfaceK: new Float32Array(BILLET.stations).fill(k),
    coreK: new Float32Array(BILLET.stations).fill(k),
    workHardening: new Float32Array(BILLET.stations),
  });

  it('a supported blow carries the exact shown roll, not a quarter turn', () => {
    const askew = { ...start(), hands: { ...rollBy(restingHands, .3), rollRad: .29 } };
    const out = blow(askew);
    expect(out.effects).toEqual([{
      type: 'strike', energy01: 1,
      blow: { atM: askew.hammer.aimM, rollRad: .29, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', die: { yawRad: 0 }, rest: expect.anything() },
    }]);
  });

  it('a blow that reaches the forge carries what the bar rests on, as copies of the contact (playtest S1, F7)', () => {
    const tip: Grip = { end: 'tip', fromEndM: 0 };
    for (const grip of [TANG_GRIP, tip]) {
      // Aim where the bar lies on the face for either grip: 20 cm from the held end.
      const aimed = { ...start(), hammer: { ...start().hammer, aimM: grip.end === 'tang' ? .2 : .1 } };
      const out = blow(aimed, { grip });
      const strike = out.effects[0]!;
      if (strike.type !== 'strike') throw new Error('expected a strike');
      const rest = strike.blow.rest!;
      const contact = solveContact(stock, grip, ANVIL_HOME, 0, ANVIL_GEOMETRY);
      expect(rest.held).toBe(grip.end);
      expect(rest.clearanceM).toEqual(contact.clearanceM);
      expect(rest.contact01).toEqual(contact.contact01);
      expect(rest.support).toEqual(contact.support);
      // The solver reuses its buffers: the forge must get arrays nothing else writes to.
      const again = blow(aimed, { grip }).effects[0]!;
      if (again.type !== 'strike') throw new Error('expected a strike');
      expect(again.blow.rest!.clearanceM).not.toBe(rest.clearanceM);
      expect(again.blow.rest!.contact01).not.toBe(rest.contact01);
      expect(again.blow.rest!.support).not.toBe(rest.support);
    }
  });

  it('with the tip grip the roll is mirrored into the section frame', () => {
    const askew = { ...start(), hands: { ...rollBy(restingHands, .3), rollRad: .3 } };
    const out = blow(askew, { grip: { end: 'tip', fromEndM: 0 } });
    expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { rollRad: -.3 } });
  });

  it('a blow where the tongs hold the bar off the anvil moves no metal, and now says to lower them (S1: the old words claimed a knock-down the code never did)', () => {
    // Tong end raised: the bar touches at the tip only, and the aim is between the tongs and that rest.
    const lifted = { ...start(), pose: { ...ANVIL_HOME, tiltRad: .1 } };
    const out = blow(lifted);
    expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: 0 }, energy01: 1 });
    // No energy, so no lower die either: nothing for the forge to do.
    expect(out.effects[0]).not.toHaveProperty('blow.rest');
    expect(out.effects[1]).toMatchObject({ type: 'remark', key: 'unsupported', text: expect.stringMatching(/tongs hold the bar off.*lower them.*right mouse/i) });
    expect(out.effects[1]).not.toMatchObject({ text: expect.stringContaining('knocks') });
    expect(out.state.lastHit).toBe(0);
  });

  // Review: at the home pose the tang side of the bar hangs 35 mm over the step, below the face it rests on. No tilt in
  // reach lays it down (27.9 mm at the lowest), so telling the player to lower the tongs sent them round in circles.
  it('a blow on the part hanging over the step moves no metal and says to slide the bar onto the face, not to lower the tongs', () => {
    for (const tiltRad of [0, .1]) {
      const nearTongs = run({ ...start(), pose: { ...ANVIL_HOME, tiltRad } }, { alongPx: -1e6 }).state;
      expect(nearTongs.hammer.aimM).toBeCloseTo(HAMMERING.jawClearM, 12);
      const at = stationAt(stock, nearTongs.hammer.aimM);
      const contact = solveContact(stock, TANG_GRIP, nearTongs.pose, 0, ANVIL_GEOMETRY);
      expect(strikeSupport(stock, TANG_GRIP, nearTongs.pose, contact, at)).toBe('lifted');
      expect(supportKind(contact.support[at]!)).toBe('step');
      const out = blow(nearTongs);
      expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: 0 } });
      expect(out.effects[1]).toMatchObject({ type: 'remark', key: 'unsupported' });
      const remark = out.effects[1]!.type === 'remark' ? out.effects[1]!.text : '';
      expect(remark, `tilt ${tiltRad}`).not.toMatch(/lower them|lower the tongs/i);
      expect(remark, `tilt ${tiltRad}`).toMatch(/over the step.*toward the heel \(D\).*on the face/);
    }
    // Why: lowered as far as the hand reaches, that part is still lifted; D, held a tenth of a second, lays it on the face.
    const lowest = { ...ANVIL_HOME, tiltRad: REACH.tiltRad[0] };
    const at = stationAt(stock, HAMMERING.jawClearM);
    expect(strikeSupport(stock, TANG_GRIP, lowest, solveContact(stock, TANG_GRIP, lowest, 0, ANVIL_GEOMETRY), at)).toBe('lifted');
    const slid = run(run(start(), { alongPx: -1e6 }).state, { slideX: 1 }, { dtS: .1 }).state;
    expect(slid.pose.x).toBeGreaterThan(ANVIL_HOME.x);
    expect(strikeSupport(stock, TANG_GRIP, slid.pose, solveContact(stock, TANG_GRIP, slid.pose, 0, ANVIL_GEOMETRY), at)).toBe('touching');
    expect(blow(slid).effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: STRIKE_ENERGY_J.heavy } });
  });

  it('says once when A or D slides the aim off everything under it, and which key brings it back (docs/16 U5)', () => {
    const offRemarks = (effects: StationEffect[]) => effects.filter((e) => e.type === 'remark' && e.key === SUPPORT_REMARK.slideOff);
    // D, toward the heel (+x), with the aim at the free end: past the end of the face, A brings it back.
    let state = run(start(), { alongPx: 1e4 }).state;
    const heel: StationEffect[] = [];
    for (let n = 0; n < 60 && heel.length === 0; n++) {
      const out = run(state, { slideX: 1 }, { dtS: .05 });
      heel.push(...offRemarks(out.effects));
      state = out.state;
    }
    expect(heel).toEqual([{ type: 'remark', key: SUPPORT_REMARK.slideOff, everyS: 8, text: SLIDE_OFF_REMARK.heel }]);
    expect(SLIDE_OFF_REMARK.heel).toMatch(/A brings it back/);
    const at = stationAt(stock, state.hammer.aimM);
    expect(strikeSupport(stock, TANG_GRIP, state.pose, solveContact(stock, TANG_GRIP, state.pose, 0, ANVIL_GEOMETRY), at)).toBe('air');
    // Still sliding, already off: said once, not every frame.
    expect(offRemarks(run(state, { slideX: 1 }, { dtS: .05 }).effects)).toEqual([]);

    // A, toward the horn (−x), with the aim near the tongs: past the horn's tip, D brings it back.
    state = run(start(), { alongPx: -1e4 }).state;
    const horn: StationEffect[] = [];
    for (let n = 0; n < 200 && horn.length === 0; n++) {
      const out = run(state, { slideX: -1 }, { dtS: .05 });
      horn.push(...offRemarks(out.effects));
      state = out.state;
    }
    expect(horn).toMatchObject([{ text: SLIDE_OFF_REMARK.horn }]);
    expect(SLIDE_OFF_REMARK.horn).toMatch(/D brings it back/);
    // Over the horn and back onto the face nothing is said: only leaving every support is.
    const back = run(state, { slideX: 1 }, { dtS: .5 });
    expect(offRemarks(back.effects)).toEqual([]);
    // A short slide that stays on the face says nothing.
    expect(offRemarks(run(start(), { slideX: 1 }, { dtS: .1 }).effects)).toEqual([]);
  });

  it('a push across off the side of the face while sliding along is not blamed on A or D (review C4)', () => {
    const offRemarks = (effects: StationEffect[]) => effects.filter((e) => e.type === 'remark' && e.key === SUPPORT_REMARK.slideOff);
    for (const slideX of [1, -1]) {
      for (const slideZ of [1, -1]) {
        let state = start();
        const said: StationEffect[] = [];
        let pushedOff = false;
        for (let n = 0; n < 30; n++) {
          const out = run(state, { slideX, slideZ }, { dtS: .05 });
          said.push(...offRemarks(out.effects));
          state = out.state;
          const at = stationAt(stock, state.hammer.aimM);
          const support = strikeSupport(stock, TANG_GRIP, state.pose, solveContact(stock, TANG_GRIP, state.pose, 0, ANVIL_GEOMETRY), at);
          // W or S has pushed it off the side, where the same slide along with no push is still on the anvil.
          const along = { ...state.pose, z: 0 };
          const alongSupport = strikeSupport(stock, TANG_GRIP, along, solveContact(stock, TANG_GRIP, along, 0, ANVIL_GEOMETRY), at);
          if ((support === 'air' || support === 'none') && alongSupport !== 'air' && alongSupport !== 'none') pushedOff = true;
        }
        expect(pushedOff, `slideX ${slideX} slideZ ${slideZ}`).toBe(true);
        expect(said, `slideX ${slideX} slideZ ${slideZ}`).toEqual([]);
      }
    }
  });

  it('a free end the tilt holds up moves no metal either, and says to raise the tongs or level (S1 keeps the tilt out of the bend)', () => {
    // Tong end lowered: the bar rests by the step and the free end stands up off the face.
    const tilted = { ...start(), pose: { ...ANVIL_HOME, tiltRad: -.06 } };
    const contact = solveContact(stock, TANG_GRIP, tilted.pose, 0, ANVIL_GEOMETRY);
    expect(strikeSupport(stock, TANG_GRIP, tilted.pose, contact, stationAt(stock, tilted.hammer.aimM))).toBe('tilted');
    const out = blow(tilted);
    expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: 0 } });
    expect(out.effects[1]).toMatchObject({ key: 'unsupported', text: expect.stringMatching(/tilt holds.*raise the tongs.*X to level/i) });
  });

  /** Stock with the section under the aim raised by `m`, as a dent on its underside leaves it when turned over. */
  const hollowUnderAim = (m: number) => {
    const s = forge.createStock(STOCK);
    s.offset[2 * stationAt(s, start().hammer.aimM) + 1] += m;
    return s;
  };

  it('a bar bridging a shallow hollow under the blow is driven down and forged, as before M1', () => {
    const shape = hollowUnderAim(.004);
    const contact = solveContact(shape, TANG_GRIP, ANVIL_HOME, 0, ANVIL_GEOMETRY);
    const at = stationAt(shape, start().hammer.aimM);
    expect(contact.clearanceM[at]).toBeCloseTo(.004, 6);
    expect(strikeSupport(shape, TANG_GRIP, ANVIL_HOME, contact, at)).toBe('bridged');
    const out = blow(start(), { shape });
    expect(out.effects).toHaveLength(1);
    expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: STRIKE_ENERGY_J.heavy } });
  });

  it('a hollow deeper than a centimetre is not bridged: the blow now bends the bar down into it (S1 set-down; M1 left it lifted and moved nothing)', () => {
    const shape = hollowUnderAim(BRIDGE_GAP_M + .002);
    const at = stationAt(shape, start().hammer.aimM);
    expect(strikeSupport(shape, TANG_GRIP, ANVIL_HOME, solveContact(shape, TANG_GRIP, ANVIL_HOME, 0, ANVIL_GEOMETRY), at)).toBe('spanning');
    const out = blow(start(), { shape });
    expect(out.effects).toHaveLength(1);
    expect(out.effects[0]).toMatchObject({ blow: { energyJ: STRIKE_ENERGY_J.heavy, rest: { held: 'tang' } } });
    // Through the forge: the raised section comes down toward the face.
    const strike = out.effects[0]!;
    if (strike.type !== 'strike') throw new Error('expected a strike');
    const before = shape.offset[2 * at + 1]!;
    const result = forge.applyStrike(shape, hot(1350), strike.blow, STOCK.carbonPct);
    expect(result.setDownM).toBeGreaterThan(.001);
    expect(shape.offset[2 * at + 1]!).toBeLessThan(before - .001);
  });

  it('a gap with support on one side only is not a bridge', () => {
    // Tilted down to the free end: the aim is between the tongs and the only contact.
    const tilted = { ...ANVIL_HOME, tiltRad: .04 };
    const contact = solveContact(stock, TANG_GRIP, tilted, 0, ANVIL_GEOMETRY);
    const at = stationAt(stock, start().hammer.aimM);
    expect(contact.clearanceM[at]).toBeGreaterThan(STRIKE_CONTACT_M);
    expect(contact.clearanceM[at]).toBeLessThan(BRIDGE_GAP_M);
    expect(strikeSupport(stock, TANG_GRIP, tilted, contact, at)).toBe('lifted');
  });

  /** A contact with the bar resting at `rests` and the blow at `at` hovering `gapM` over the face. */
  const resting = (rests: number[], at: number, gapM: number) => {
    const c = newContact();
    c.floating = false;
    c.clearanceM.fill(.02);
    for (const i of rests) {
      c.clearanceM[i] = 0;
      c.contact01[i] = 1;
    }
    c.clearanceM[at] = gapM;
    return c;
  };
  // Stock stations are 6.25 mm long: 6 stations is 37.5 mm, 7 is 43.75 mm.
  const level = ANVIL_HOME;

  it('rests on both sides close by carry a shallow gap; far apart they span it, and the blow now bends the bar down between them (S1; in M1 it only sprang)', () => {
    expect(strikeSupport(stock, TANG_GRIP, level, resting([20, 32], 26, .004), 26)).toBe('bridged');
    expect(strikeSupport(stock, TANG_GRIP, level, resting([19, 32], 26, .004), 26)).toBe('spanning');
    // A horn-to-face span of 20 cm over a centimetre of air.
    expect(strikeSupport(stock, TANG_GRIP, level, resting([2, 34], 18, .009), 18)).toBe('spanning');
    // Deeper than a centimetre is spanned too, however close the rests.
    expect(strikeSupport(stock, TANG_GRIP, level, resting([20, 32], 26, .015), 26)).toBe('spanning');
    expect(strikeMovesMetal('spanning')).toBe(true);
    expect(strikeMovesMetal('bridged')).toBe(true);
  });

  it('past the last rest toward the free end, a dent hovering close by is forged; farther or higher the blow bends it down (S1; M1: spanning or lifted); tilted up, it is not struck (review #2)', () => {
    // Tang grip: the free end is at the high indices.
    expect(strikeSupport(stock, TANG_GRIP, level, resting([30, 41], 47, .006), 47)).toBe('overhung');
    expect(strikeMovesMetal('overhung')).toBe(true);
    // Too far from the rest for the hammer's face to bear on it, or too high: a cantilever the blow sets down.
    expect(strikeSupport(stock, TANG_GRIP, level, resting([30, 40], 47, .006), 47)).toBe('proud');
    expect(strikeSupport(stock, TANG_GRIP, level, resting([30, 41], 47, .021), 47)).toBe('proud');
    expect(strikeMovesMetal('proud')).toBe(true);
    // Tilted free end up, the tilt alone lifts it more than a millimetre over 37.5 mm: the tilt is not bent out.
    expect(strikeSupport(stock, TANG_GRIP, { ...level, tiltRad: -.05 }, resting([30, 41], 47, .006), 47)).toBe('tilted');
    expect(strikeSupport(stock, TANG_GRIP, { ...level, tiltRad: -.05 }, resting([30, 41], 47, .021), 47)).toBe('tilted');
    expect(strikeMovesMetal('tilted')).toBe(false);
    // Tip grip: the free end is at the low indices.
    const tip: Grip = { end: 'tip', fromEndM: 0 };
    expect(strikeSupport(stock, tip, level, resting([6, 17], 0, .006), 0)).toBe('overhung');
    expect(strikeSupport(stock, tip, level, resting([7, 17], 0, .006), 0)).toBe('proud');
  });

  it('short of its only rest, which is toward the free end: close beside it and shallow the blow is carried (S1, the mirror of overhung; M1 called every such gap lifted)', () => {
    // Edge-up beside the widest point of a tongue: 3 mm up, the rest four stations (25 mm) toward the free end.
    expect(strikeSupport(stock, TANG_GRIP, level, resting([44], 40, .003), 40)).toBe('hung');
    expect(strikeMovesMetal('hung')).toBe(true);
    // The same rests seen from the tip grip: station 47 is by the tongs, its rests toward the free end.
    const tip: Grip = { end: 'tip', fromEndM: 0 };
    expect(strikeSupport(stock, tip, level, resting([30, 41], 47, .006), 47)).toBe('hung');
    // Still lifted: the rest farther than a face width, the gap deeper than a centimetre, or the tong end tilted up
    // (25 mm × sin 0.05 is more than a millimetre). The tongs hold it there and no blow bends a bar against a hand.
    expect(strikeSupport(stock, TANG_GRIP, level, resting([47], 40, .003), 40)).toBe('lifted');
    expect(strikeSupport(stock, TANG_GRIP, level, resting([44], 40, .012), 40)).toBe('lifted');
    expect(strikeSupport(stock, TANG_GRIP, { ...level, tiltRad: .05 }, resting([44], 40, .003), 40)).toBe('lifted');
    expect(strikeMovesMetal('lifted')).toBe(false);
  });

  it('a station with nothing under it is not struck: there is nothing to set it down onto (S1 bends only toward a finite gap)', () => {
    // Slid toward the heel, the free end hangs past the end of the face.
    const pose = { ...ANVIL_HOME, x: -.05 };
    const state = run({ ...start(), pose }, { alongPx: 200 }).state;
    const at = stationAt(stock, state.hammer.aimM);
    const contact = solveContact(stock, TANG_GRIP, pose, 0, ANVIL_GEOMETRY);
    expect(contact.clearanceM[at]).toBe(Infinity);
    expect(strikeSupport(stock, TANG_GRIP, pose, contact, at)).toBe('air');
    expect(strikeMovesMetal('air')).toBe(false);
    const out = blow(state);
    expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: 0 } });
    expect(out.effects[1]).toMatchObject({ key: 'unsupported', text: 'Nothing under the bar there — hold A to slide it back over the face.' });
  });

  it('a station at no gap is touching even if the rest of the bar is not', () => {
    const c = resting([], 47, 0);
    c.floating = true;
    expect(strikeSupport(stock, TANG_GRIP, level, c, 47)).toBe('touching');
  });

  it('hit and turn: every blow of the draw-out forges, dent down or not (review #2)', () => {
    const shape = forge.createStock(STOCK);
    const material = {
      surfaceK: new Float32Array(BILLET.stations).fill(1200),
      coreK: new Float32Array(BILLET.stations).fill(1200),
      workHardening: new Float32Array(BILLET.stations),
    };
    // Aim at the free end, as the loop spec does.
    let state = run(start(), { alongPx: 120 }).state;
    const length0 = forge.lengthM(shape);
    for (let n = 0; n < 14; n++) {
      const f = { shape, lengthM: forge.lengthM(shape) };
      state = { ...state, hands: { ...state.hands, rollRad: state.hands.rollTargetRad } };
      const out = blow(state, f);
      const strike = out.effects.find((e) => e.type === 'strike');
      expect(strike, `blow ${n}`).toMatchObject({ blow: { energyJ: STRIKE_ENERGY_J.heavy } });
      if (strike?.type === 'strike') forge.applyStrike(shape, material, strike.blow, STOCK.carbonPct);
      state = run(out.state, { quarter: true }, f).state;
    }
    // ×1.125 before strike v2 phase B. The face now spreads a bar by its contact patch, and a bar drawn narrower than
    // the face spreads more and lengthens less under it (×1.091); the peen across the bar is the die that draws.
    expect(forge.lengthM(shape) / length0).toBeGreaterThan(1.08);
  });

  it('the playtest dead end: a tip flattened on one face and turned over is set down by the first blow, and the blows after it land (S1)', () => {
    // 45 heavy blows over the last 6 cm leave a 3 mm tip, its centre 10.5 mm toward the face it was struck on. Since
    // strike v2 phase C the face thins below 3 mm, so the smith stops striking a spot once it is there (as in
    // tests/bend.test.ts `flattened`).
    const shape = forge.createStock(STOCK);
    for (let n = 0; n < 45; n++) {
      const atM = forge.lengthM(shape) - .06 * ((n % 5) + .5) / 5;
      if (extentAlong(shape, stationAt(shape, atM), 0, 1) <= STRIKE.minThicknessM + 2e-4) continue;
      forge.applyStrike(shape, hot(1350), { atM, rollRad: 0, energyJ: 90, hammer: 'face' }, STOCK.carbonPct);
    }
    // Q Q: turned over, the tip stands 21 mm off the face (the playtest's "18 mm" on a thicker tip).
    const turned = { ...start(), hands: { ...restingHands, rollTargetRad: Math.PI, rollRad: Math.PI } };
    const f = () => ({ shape, lengthM: forge.lengthM(shape) });
    let state = run(turned, { alongPx: 1e4 }, f()).state;
    const at = stationAt(shape, state.hammer.aimM);
    expect(at).toBe(BILLET.stations - 1);
    const supportNow = () => {
      const contact = solveContact(shape, TANG_GRIP, state.pose, Math.PI, ANVIL_GEOMETRY);
      return { support: strikeSupport(shape, TANG_GRIP, state.pose, contact, at), gap: contact.clearanceM[at]! };
    };
    expect(supportNow().support).toBe('proud');
    expect(supportNow().gap).toBeCloseTo(.021, 3);
    const results = [];
    for (let n = 0; n < 3; n++) {
      const out = blow(state, f());
      const strike = out.effects.find((e) => e.type === 'strike');
      if (strike?.type !== 'strike') throw new Error('expected a strike');
      // Every blow carries its energy and none is turned away as unsupported: in M1 all thirty did nothing.
      expect(strike.blow.energyJ, `blow ${n}`).toBe(STRIKE_ENERGY_J.heavy);
      expect(out.effects.some((e) => e.type === 'remark' && e.key === 'unsupported'), `blow ${n}`).toBe(false);
      results.push(forge.applyStrike(shape, hot(1350), strike.blow, STOCK.carbonPct));
      state = out.state;
    }
    expect(results[0]!.setDownM).toBeCloseTo(.021, 3);
    expect(results[0]!.bendJ).toBeLessThan(3);
    expect(supportNow()).toMatchObject({ support: 'touching' });
    expect(results[1]!.setDownM ?? 0).toBe(0);
    expect(results[2]!.setDownM ?? 0).toBe(0);
  });

  it('a blow over nothing moves no metal and says the bar swings in the tongs', () => {
    const out = blow({ ...start(), pose: { ...ANVIL_HOME, z: .1 } });
    expect(out.effects[0]).toMatchObject({ type: 'strike', blow: { energyJ: 0 } });
    expect(out.effects[1]).toMatchObject({ text: expect.stringContaining('swings in the tongs') });
  });
});

describe('exit check: the same gestures at 30, 60 and 144 Hz give the same final pose', () => {
  /**
   * A gesture script in sixths of a second, so every boundary falls on a frame at all three rates (as a key that
   * is held for a whole number of frames does). Holds apply to frames starting inside the span; mouse and wheel
   * travel is spread over the frames in proportion to their overlap; presses land on the frame containing them.
   */
  type Span = { from: number; to: number; hold?: Partial<AnvilIntents>; travel?: Partial<Record<'dx' | 'dy' | 'alongPx' | 'acrossPx' | 'rollNotches', number>> };
  const S = 1 / 6;
  const script: Span[] = [
    { from: 0, to: 3 * S, hold: { slideX: -1 } },
    { from: 3 * S, to: 5 * S, hold: { slideZ: 1 } },
    { from: 5 * S, to: 6 * S, travel: { rollNotches: 4.5 } },
    { from: 6 * S, to: 9 * S, hold: { tilting: true }, travel: { dy: -120 } },
    { from: 9 * S, to: 10 * S, hold: { angling: true }, travel: { dx: 60 } },
    { from: 10 * S, to: 12 * S, travel: { alongPx: 140, acrossPx: 12 } },
    { from: 12 * S, to: 13 * S, hold: { regrip: true } },
    // Push hard into the reach limit, and tilt hard into the hold limit on the long bar.
    { from: 13 * S, to: 27 * S, hold: { slideX: 1, fine: false } },
    { from: 27 * S, to: 30 * S, hold: { slideX: -1 } },
    { from: 30 * S, to: 33 * S, hold: { tilting: true }, travel: { dy: -400 } },
    { from: 33 * S, to: 34 * S, travel: { rollNotches: -2.25 } },
  ];
  // G held while the mouse moves 60 px over half a second: the tongs slide up the bar (review #9).
  script.push({ from: 35 * S, to: 38 * S, hold: { regrip: true }, travel: { dx: 60, alongPx: 60 } });
  const presses: { at: number; intent: Partial<AnvilIntents> }[] = [{ at: 34.5 * S, intent: { quarter: true } }];
  const END = 43 * S;

  function replay(hz: number) {
    const dt = 1 / hz;
    let state = start();
    let grip: Grip = TANG_GRIP;
    const frames = Math.round(END * hz);
    for (let n = 0; n < frames; n++) {
      const t0 = n * dt, t1 = (n + 1) * dt;
      const intents: AnvilIntents = { ...idle };
      for (const span of script) {
        if (t0 >= span.from - 1e-9 && t0 < span.to - 1e-9) Object.assign(intents, span.hold);
        const overlap = Math.max(0, Math.min(t1, span.to) - Math.max(t0, span.from)) / (span.to - span.from);
        for (const [key, total] of Object.entries(span.travel ?? {})) {
          (intents as unknown as Record<string, number>)[key] += total * overlap;
        }
      }
      for (const p of presses) if (p.at >= t0 && p.at < t1) Object.assign(intents, p.intent);
      const out = stepAnvil(state, intents, facts({ dtS: dt, shape: long, lengthM: forge.lengthM(long), grip }));
      for (const e of out.effects) if (e.type === 'grip') grip = e.grip;
      state = { ...out.state, hands: settleRoll(out.state.hands, dt) };
    }
    return { state, grip };
  }

  it('ends on the same pose, roll, aim, hammer angle and grip', () => {
    const [a, b, c] = [30, 60, 144].map(replay);
    for (const other of [b!, c!]) {
      expect(other.grip.end).toBe(a!.grip.end);
      expect(other.grip.fromEndM).toBeCloseTo(a!.grip.fromEndM, 9);
      expect(other.state.pose.x).toBeCloseTo(a!.state.pose.x, 6);
      expect(other.state.pose.z).toBeCloseTo(a!.state.pose.z, 6);
      expect(other.state.pose.tiltRad).toBeCloseTo(a!.state.pose.tiltRad, 6);
      expect(other.state.hands.rollTargetRad).toBeCloseTo(a!.state.hands.rollTargetRad, 9);
      expect(other.state.hands.rollRad).toBeCloseTo(a!.state.hands.rollRad, 6);
      expect(other.state.hammer.aimM).toBeCloseTo(a!.state.hammer.aimM, 9);
      expect(other.state.hammer.acrossM).toBeCloseTo(a!.state.hammer.acrossM, 9);
      expect(other.state.hammer.tiltRad).toBeCloseTo(a!.state.hammer.tiltRad, 9);
    }
    // The script really reached both limits and took the other end.
    const end = a!.state;
    expect(a!.grip.end).toBe('tip');
    expect(a!.grip.fromEndM).toBeCloseTo(60 * HANDLING.biteMPerPx, 9);
    expect(end.pose.x).toBeCloseTo(REACH.x[1] - HANDLING.slideXMps * .5, 9);
    // The tilt stopped at the hold limit (it is checked at the roll of the moment; the roll changed after).
    expect(end.pose.tiltRad).toBeGreaterThan(.1);
    expect(end.pose.tiltRad).toBeLessThan(REACH.tiltRad[1]);
    // Q after a part roll squares it rather than turning a quarter.
    expect(end.hands.rollTargetRad).toBe(0);
  });
});
