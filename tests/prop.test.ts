/**
 * docs/16 1a, A1: a blow the tongs hold off the anvil names what holds the bar up and a way out the solver has
 * checked. The replay's two stuck bars are rebuilt through the real rules (tests/helpers/replayBars.ts); every way
 * out is then taken through the anvil rule's own keys, not assumed.
 */
import { describe, expect, it } from 'vitest';
import type { BilletShape, Pattern } from '../src/contracts/billet';
import { BILLET, STOCK, STRIKE_ENERGY_J } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Grip, PieceStatus } from '../src/contracts/workpiece';
import { captionProp, supportLabel } from '../src/core/stations/anvil';
import { forge } from '../src/forge';
import { SUPPORT } from '../src/forge/tuning';
import { solveContact, strikeSupport, supportKind } from '../src/game/contact';
import { TANG_GRIP } from '../src/game/grip';
import { HAMMERING, newHammer } from '../src/game/hammering';
import { restingHands } from '../src/game/hands';
import { ANVIL_HOME } from '../src/game/pose';
import { onAnvil, propOf, REACH_FULL_M, wayOut, type WayOut, type WayOutAdvice } from '../src/game/prop';
import {
  HANDLING, newAnvil, stationAt, stepAnvil, SUPPORT_REMARK, type AnvilFacts, type AnvilIntents, type AnvilState,
} from '../src/game/stations/anvil';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { chiselAt18, swordAt17, type ReplayBar } from './helpers/replayBars';

const N = BILLET.stations;
const status: PieceStatus = { worked: true, finished: false, decorativeGrip: true };
const GUIDES: Pattern[] = ['Spatula', 'Paddle', 'Knife', 'Short sword'];
const idle: AnvilIntents = {
  take: false, cut: false, cancel: false, face: false, digit: null, fine: false, dx: 0, dy: 0, alongPx: 0, acrossPx: 0,
  slideX: 0, slideZ: 0, tilting: false, angling: false, regrip: false, sight: false, rollNotches: 0, quarter: false,
  turn: 0, level: false, finish: false, decorate: false, guide: false, press: false, release: false,
};

/** The anvil rule over a bar: its state, and the shape and grip the controller would hand it. */
class AtTheAnvil {
  state: AnvilState;
  constructor(public shape: BilletShape, public grip: Grip, pose: BarPose, rollRad: number, aimM: number) {
    const hammer = { ...newHammer(forge.lengthM(shape)), aimM };
    this.state = { ...newAnvil(hammer, { ...restingHands, rollRad, rollTargetRad: rollRad }), pose };
  }

  facts(patch: Partial<AnvilFacts> = {}): AnvilFacts {
    return {
      dtS: 1 / 60, lengthM: forge.lengthM(this.shape), shape: this.shape, anvil: ANVIL_GEOMETRY, grip: this.grip, status,
      guide: null, guides: GUIDES, aimHalfWidthM: .011, hasSnapshot: true, plan: null, ...patch,
    };
  }

  /** One frame; grip effects are kept, as the store would, and the shown roll settles on its target. */
  step(intents: Partial<AnvilIntents>, patch: Partial<AnvilFacts> = {}) {
    const out = stepAnvil(this.state, { ...idle, ...intents }, this.facts(patch));
    for (const e of out.effects) if (e.type === 'grip') this.grip = e.grip;
    this.state = { ...out.state, hands: { ...out.state.hands, rollRad: out.state.hands.rollTargetRad } };
    return out;
  }

  /** A full swing: wind up, release, impact. Returns the impact frame's effects. */
  blow() {
    this.step({ press: true });
    for (let t = 0; t < HAMMERING.windUpS + .05; t += 1 / 60) this.step({});
    this.step({ release: true });
    return this.step({}, { dtS: HAMMERING.downswingS }).effects;
  }

  /** Take the named way out with the keys. */
  take({ way, levelFirst, squareFirst }: WayOutAdvice) {
    if (levelFirst || way === 'level') this.step({ level: true });
    // "square it (Q), then turn it over (Q twice)": off square, the first Q only squares the bar.
    else if (squareFirst && way === 'turnOver') this.step({ quarter: true });
    if (way === 'turnOver') for (let n = 0; n < 2; n++) this.step({ quarter: true });
    if (way === 'slideHeel') this.step({ slideX: 1 }, { dtS: 2 });
    if (way === 'otherEnd') {
      this.step({ regrip: true });
      this.step({ regrip: false });
    }
  }

  support() {
    const { pose, hands, hammer } = this.state;
    const at = stationAt(this.shape, hammer.aimM);
    return strikeSupport(this.shape, this.grip, pose, solveContact(this.shape, this.grip, pose, hands.rollRad, ANVIL_GEOMETRY), at);
  }
}

const atTheAnvil = (bar: ReplayBar, aimM = bar.aimM) => new AtTheAnvil(bar.shape, bar.grip, bar.pose, bar.rollRad, aimM);
const remarkOf = (effects: ReturnType<AtTheAnvil['blow']>) =>
  effects.find((e): e is Extract<typeof e, { type: 'remark' }> => e.type === 'remark');
const strikeOf = (effects: ReturnType<AtTheAnvil['blow']>) =>
  effects.find((e): e is Extract<typeof e, { type: 'strike' }> => e.type === 'strike')!;

describe('the replay sword: the end it was struck on edge props the whole bar (docs/16 A1)', () => {
  it('the dead blow names the end and Q twice, not the tongs; Q twice lays the aim down and the blow carries its energy', () => {
    for (const aimM of [0.1745, 0.2342, 0.2642]) {
      const sword = swordAt17();
      expect(sword.support(aimM), `aim ${aimM}`).toBe('lifted');
      const anvil = atTheAnvil(sword, aimM);
      const dead = anvil.blow();
      expect(strikeOf(dead).blow.energyJ).toBe(0);
      const remark = remarkOf(dead)!;
      expect(remark).toMatchObject({ key: SUPPORT_REMARK.unsupported });
      expect(remark.text).toBe('The end holds the bar up off the face — turn it over (Q twice) and it lies flat.');
      expect(remark.text).not.toMatch(/lower|right mouse/i);
      anvil.take({ way: 'turnOver', levelFirst: false, squareFirst: false });
      expect(anvil.support(), `aim ${aimM}`).toBe('touching');
      expect(strikeOf(anvil.blow()).blow.energyJ).toBe(STRIKE_ENERGY_J.heavy);
    }
  });

  it('off square, the advice squares the bar first: Q twice there only squares it and turns it a quarter (review C1)', () => {
    const sword = swordAt17();
    const aimM = 0.1745;
    // A wheel notch short of the quarter it was struck at.
    const notch = -HANDLING.rollRadPerNotch;
    const anvil = new AtTheAnvil(sword.shape, sword.grip, sword.pose, sword.rollRad + notch, aimM);
    expect(anvil.support()).toBe('lifted');
    const remark = remarkOf(anvil.blow())!;
    expect(remark.text).toBe('The end holds the bar up off the face — square it (Q), then turn it over (Q twice) and it lies flat.');
    // The keys as the old words had them: Q twice from here only squares the bar and turns it a quarter, on edge.
    const twice = new AtTheAnvil(sword.shape, sword.grip, sword.pose, sword.rollRad + notch, aimM);
    for (let n = 0; n < 2; n++) twice.step({ quarter: true });
    expect(twice.state.hands.rollRad).toBeCloseTo(sword.rollRad + Math.PI / 2, 9);
    // As the advice says: square it, then turn it over.
    anvil.take({ way: 'turnOver', levelFirst: false, squareFirst: true });
    expect(anvil.state.hands.rollRad).toBeCloseTo(sword.rollRad + Math.PI, 9);
    expect(anvil.support()).toBe('touching');
    expect(strikeOf(anvil.blow()).blow.energyJ).toBe(STRIKE_ENERGY_J.heavy);
  });

  it('the caption names the prop instead of blaming the tongs: "Lifted 4 mm: the end holds it up"', () => {
    const sword = swordAt17();
    const contact = sword.contact();
    const at = stationAt(sword.shape, 0.1745);
    const support = strikeSupport(sword.shape, sword.grip, sword.pose, contact, at);
    const kind = supportKind(contact.support[at]!);
    const piece = { shape: sword.shape, grip: sword.grip };
    const prop = captionProp(piece, sword.pose, contact, at, kind, support);
    expect(prop).toMatchObject({ station: N - 1, fromFreeEndM: 0 });
    expect(supportLabel(kind, contact.clearanceM[at]!, support, prop)).toBe('Lifted 4 mm: the end holds it up');
    // With the tong end raised the tongs do hold it up: the old words stand.
    expect(captionProp(piece, { ...sword.pose, tiltRad: .05 }, contact, at, kind, support)).toBeNull();
  });
});

describe('the replay chisel: a bulb at the end, a neck hung beside it (docs/16 A1)', () => {
  it('no turn, slide or regrip lays the neck down, so the advice is to dress the end', () => {
    const chisel = chiselAt18();
    // Lifted a face width from the bulb: the dead blow says to dress the end.
    const lifted = atTheAnvil(chisel, 0.27);
    expect(chisel.support(0.27)).toBe('lifted');
    expect(remarkOf(lifted.blow())).toMatchObject({
      key: SUPPORT_REMARK.unsupported,
      text: 'The end holds the bar up off the face — dress it: strike the end flat, turn it over (Q twice), strike it again.',
    });
    // Hung 4.6 mm beside it: the blow still lands, forged in the air, and says the same, on its own key.
    const hung = atTheAnvil(chisel, 0.2915);
    expect(chisel.support(0.2915)).toBe('hung');
    const at = stationAt(chisel.shape, 0.2915);
    expect(chisel.contact().clearanceM[at]!).toBeGreaterThan(REACH_FULL_M);
    const effects = hung.blow();
    expect(strikeOf(effects).blow.energyJ).toBe(STRIKE_ENERGY_J.heavy);
    expect(remarkOf(effects)).toMatchObject({
      key: SUPPORT_REMARK.propped,
      text: 'The end holds the bar up, so this part is forged in the air — dress it: strike the end flat, turn it over (Q twice), strike it again.',
    });
  });

  it('dressing the end as advised (three blows, Q twice, three blows, Q twice) brings the bar back down onto its body', () => {
    const chisel = chiselAt18();
    expect(chisel.contact().heldY * 1000).toBeCloseTo(15.68, 1);
    for (let side = 0; side < 2; side++) {
      chisel.aimM = chisel.length - 0.004;
      for (let n = 0; n < 3; n++) expect(onAnvil(chisel.blow().support)).toBe(true);
      chisel.q(2);
    }
    // 12.00 mm is the stock's half thickness: the bar lies on its body again.
    expect(chisel.contact().heldY * 1000).toBeCloseTo(12.0, 2);
    expect(chisel.support(0.2915)).toBe('touching');
  });
});

describe('the way out is the one the keys give (seeded)', () => {
  /** A small deterministic generator (mulberry32). */
  const rng = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /**
   * Stock with its last `span` stations standing `dropM` past the body's line: pushed down on one face (a bump, or
   * a bow if ramped), or spread past both faces (a bulb, as blows on edge leave an end).
   */
  const bumped = (dropM: number, span: number, kind: 'bump' | 'bow' | 'bulb') => {
    const shape = forge.createStock(STOCK);
    for (let k = 0; k < span; k++) {
      const i = N - 1 - k;
      if (kind === 'bulb') {
        const grow = 1 + dropM / (STOCK.thicknessM / 2);
        for (let j = 0; j < BILLET.radial; j++) shape.section[(i * BILLET.radial + j) * 2 + 1] *= grow;
      } else shape.offset[2 * i + 1] -= kind === 'bow' ? dropM * (span - k) / span : dropM;
    }
    return shape;
  };

  it('on bars with a bump or a bow near one end, taking the named way out puts the aim on the anvil', () => {
    const random = rng(1606);
    const seen = new Map<WayOut, number>();
    let cases = 0;
    let offSquareTurns = 0;
    for (let trial = 0; trial < 1000 && cases < 200; trial++) {
      const kind = (['bump', 'bow', 'bulb'] as const)[Math.floor(random() * 3)]!;
      const shape = bumped(0.002 + 0.012 * random(), 1 + Math.floor(random() * 6), kind);
      const grip: Grip = random() < .7 ? TANG_GRIP : { end: 'tip', fromEndM: 0 };
      // A quarter turn, or (review C1) one or two wheel notches either side of one.
      const notches = random() < .5 ? 0 : (random() < .5 ? -1 : 1) * (1 + Math.floor(random() * 2));
      const rollRad = Math.floor(random() * 4) * Math.PI / 2 + notches * HANDLING.rollRadPerNotch;
      const pose: BarPose = { ...ANVIL_HOME, x: ANVIL_HOME.x + .1 * random() - .05, tiltRad: random() < .3 ? .06 * random() : 0 };
      const aimM = HAMMERING.jawClearM + random() * (forge.lengthM(shape) - HAMMERING.jawClearM);
      const at = stationAt(shape, aimM);
      const contact = solveContact(shape, grip, pose, rollRad, ANVIL_GEOMETRY);
      if (strikeSupport(shape, grip, pose, contact, at) !== 'lifted' || supportKind(contact.support[at]!) !== 'face') continue;
      cases++;
      expect(propOf(shape, grip, contact, at), `trial ${trial}`).not.toBeNull();
      const advice = wayOut(shape, grip, pose, rollRad, ANVIL_GEOMETRY, at);
      seen.set(advice.way, (seen.get(advice.way) ?? 0) + 1);
      if (advice.way === 'dressEnd') continue;
      const anvil = new AtTheAnvil(shape, grip, pose, rollRad, aimM);
      expect(advice.squareFirst, `trial ${trial}`).toBe(notches !== 0);
      if (advice.squareFirst && advice.way === 'turnOver' && !advice.levelFirst) offSquareTurns++;
      anvil.take(advice);
      expect(onAnvil(anvil.support()), `trial ${trial}: ${JSON.stringify(advice)}`).toBe(true);
    }
    expect(cases).toBeGreaterThan(100);
    // Bars off square that must be squared before they turn over (review C1): the case the old test never drew.
    expect(offSquareTurns).toBeGreaterThan(10);
    // The trials reach every way out the keys can take.
    for (const way of ['level', 'turnOver', 'slideHeel', 'otherEnd'] as const) expect(seen.get(way) ?? 0, way).toBeGreaterThan(0);
  });
});

it('the hung threshold mirrors the forge: a station hovering past it takes less than its whole share', () => {
  expect(REACH_FULL_M).toBe(SUPPORT.reachFullM);
});
