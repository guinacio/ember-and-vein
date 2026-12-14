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
import { lieOf } from '../src/game/lie';
import { ANVIL_HOME } from '../src/game/pose';
import { onAnvil, propOf, REACH_FULL_M, wayOut, type WayOut, type WayOutAdvice } from '../src/game/prop';
import {
  HANDLING, newAnvil, stationAt, stepAnvil, SUPPORT_REMARK, type AnvilFacts, type AnvilIntents, type AnvilState,
} from '../src/game/stations/anvil';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { chiselAt18, knifeOnEdge, swordAt17, type ReplayBar } from './helpers/replayBars';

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
    else if (squareFirst && (way === 'turnOver' || way === 'layFlat')) this.step({ quarter: true });
    if (way === 'turnOver') for (let n = 0; n < 2; n++) this.step({ quarter: true });
    if (way === 'layFlat') this.step({ quarter: true });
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
      anvil.take({ way: 'turnOver', levelFirst: false, squareFirst: false, onEdge: false });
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
    anvil.take({ way: 'turnOver', levelFirst: false, squareFirst: true, onEdge: false });
    expect(anvil.state.hands.rollRad).toBeCloseTo(sword.rollRad + Math.PI, 9);
    expect(anvil.support()).toBe('touching');
    expect(strikeOf(anvil.blow()).blow.energyJ).toBe(STRIKE_ENERGY_J.heavy);
  });

  it('the caption names the prop instead of blaming the tongs: "Lifted 6 mm: the end holds it up"', () => {
    const sword = swordAt17();
    const contact = sword.contact();
    const at = stationAt(sword.shape, 0.1745);
    const support = strikeSupport(sword.shape, sword.grip, sword.pose, contact, at);
    const kind = supportKind(contact.support[at]!);
    const piece = { shape: sword.shape, grip: sword.grip };
    const prop = captionProp(piece, sword.pose, contact, at, kind, support);
    expect(prop).toMatchObject({ station: N - 1, fromFreeEndM: 0 });
    // 6 mm with the die the game sends (4 mm in the replay, before strike v2).
    expect(supportLabel(kind, contact.clearanceM[at]!, support, prop)).toBe('Lifted 6 mm: the end holds it up');
    // With the tong end raised the tongs do hold it up: the old words stand.
    expect(captionProp(piece, { ...sword.pose, tiltRad: .05 }, contact, at, kind, support)).toBeNull();
  });
});

describe('the replay chisel: a bulb at the end, a neck hung beside it (docs/16 A1)', () => {
  it('where the bar lies flat no turn, slide or regrip lays it down, so the advice is to dress the end', () => {
    const chisel = chiselAt18();
    // Lifted a face width from the bulb, where the bar lies flat (25.8 mm across, 19.0 tall): dress the end.
    const lifted = atTheAnvil(chisel, 0.27);
    expect(chisel.support(0.27)).toBe('lifted');
    expect(remarkOf(lifted.blow())).toMatchObject({
      key: SUPPORT_REMARK.unsupported,
      text: 'The end holds the bar up off the face — dress it: strike the end flat, turn it over (Q twice), strike it again.',
    });
  });

  it('the neck beside the bulb stands on its edge: the advice names the edge and Q lays it down (round 3)', () => {
    const chisel = chiselAt18();
    // Hung 3.3 mm beside the bulb: the blow still lands, forged in the air, and says why on its own key. The neck is
    // 11.6 mm across and 16.1 tall there, on its edge, and a quarter turn lays it on the anvil.
    const hung = atTheAnvil(chisel, 0.2915);
    expect(chisel.support(0.2915)).toBe('hung');
    const at = stationAt(chisel.shape, 0.2915);
    expect(lieOf(chisel.shape, chisel.grip, at, chisel.rollRad)).toBe('edge');
    expect(chisel.contact().clearanceM[at]!).toBeGreaterThan(REACH_FULL_M);
    const effects = hung.blow();
    expect(strikeOf(effects).blow.energyJ).toBe(STRIKE_ENERGY_J.heavy);
    expect(remarkOf(effects)).toMatchObject({
      key: SUPPORT_REMARK.propped,
      text: 'The end holds the bar up while the bar stands on its edge, so this part is forged in the air — lay it flat (Q).',
    });
    hung.take({ way: 'layFlat', levelFirst: false, squareFirst: false, onEdge: true });
    // Flat, it stands proud of the face: the blow sets it down and forges it.
    expect(hung.support()).toBe('proud');
    expect(lieOf(chisel.shape, chisel.grip, at, hung.state.hands.rollTargetRad)).toBe('flat');
  });

  it('dressing the end as advised (three blows, Q twice, three blows, Q twice) brings the bar back down onto its body', () => {
    const chisel = chiselAt18();
    // The bulb holds the tongs 16.3 mm up (15.7 mm in the replay, before strike v2's flow law and dies).
    expect(chisel.contact().heldY * 1000).toBeCloseTo(16.33, 1);
    for (let side = 0; side < 2; side++) {
      chisel.aimM = chisel.length - 0.004;
      for (let n = 0; n < 3; n++) expect(onAnvil(chisel.blow().support)).toBe(true);
      chisel.q(2);
    }
    // From 16.3 mm down to 13.0: 12.00 mm is the stock's half thickness, and the bar lies on its body again but for
    // the neck, still on its edge, touching 1.0 mm proud of that line (exactly 12.00 in the replay, before strike v2).
    expect(chisel.contact().heldY * 1000).toBeCloseTo(13.041, 2);
    expect(chisel.support(0.2915)).toBe('touching');
  });
});

describe('the r3 knife: struck on its edge, the end props it on both edges but not on its faces (round 3 item 1)', () => {
  it('the dead blow says the bar is on its edge and that Q lays it flat; X does not, and Q does', () => {
    const knife = knifeOnEdge();
    const at = stationAt(knife.shape, knife.aimM);
    expect(knife.quarter).toBe(1);
    expect(lieOf(knife.shape, knife.grip, at, knife.rollRad)).toBe('edge');
    // On either edge the end holds it up; on either face the aim is on the anvil.
    expect([0, 1, 2, 3].map((q) => onAnvil(knife.support(knife.aimM, knife.pose, q)))).toEqual([true, false, true, false]);
    const anvil = atTheAnvil(knife);
    const dead = anvil.blow();
    expect(strikeOf(dead).blow.energyJ).toBe(0);
    // It used to say only "hold D to slide the bar toward the heel": the edge went unnamed, and Q Q (the other edge)
    // fails here. The roll is square (q1), so there is nothing for X to square.
    expect(remarkOf(dead)).toMatchObject({
      key: SUPPORT_REMARK.unsupported,
      text: 'The end holds the bar up off the face while the bar stands on its edge — lay it flat (Q).',
    });
    const levelled = atTheAnvil(knife);
    levelled.step({ level: true });
    expect(levelled.state.hands.rollTargetRad).toBeCloseTo(knife.rollRad, 12);
    expect(levelled.support()).toBe('lifted');
    anvil.take({ way: 'layFlat', levelFirst: false, squareFirst: false, onEdge: true });
    expect(onAnvil(anvil.support())).toBe(true);
    expect(strikeOf(anvil.blow()).blow.energyJ).toBe(STRIKE_ENERGY_J.heavy);
  });

  it('off square near the edge, Q first squares it: the words say so and the keys agree', () => {
    const knife = knifeOnEdge();
    const anvil = new AtTheAnvil(knife.shape, knife.grip, knife.pose, knife.rollRad + HANDLING.rollRadPerNotch, knife.aimM);
    const remark = remarkOf(anvil.blow())!;
    expect(remark.text).toBe('The end holds the bar up off the face while the bar stands on its edge — square it (Q), then lay it flat (Q).');
    anvil.take({ way: 'layFlat', levelFirst: false, squareFirst: true, onEdge: true });
    expect(anvil.state.hands.rollTargetRad).toBeCloseTo(knife.rollRad + Math.PI / 2, 12);
    expect(onAnvil(anvil.support())).toBe(true);
  });
});

describe('a Q or X pressed in the downswing: the advice is for the bar as they leave it (round 3b item 1)', () => {
  /** Wind up and release, press `keys` one per frame while the hammer comes down, then the impact frame. */
  const blowThen = (anvil: AtTheAnvil, keys: Partial<AnvilIntents>[]) => {
    anvil.step({ press: true });
    for (let t = 0; t < HAMMERING.windUpS + .05; t += 1 / 60) anvil.step({});
    anvil.step({ release: true });
    for (const k of keys) {
      anvil.step(k, { dtS: .001 });
      expect(anvil.state.hammer.phase).toBe('down');
    }
    return anvil.step({}, { dtS: HAMMERING.downswingS }).effects;
  };

  it('click then Q on the knife on edge: the blow is dead, but the Q lays it flat, so no "lay it flat (Q)"', () => {
    const knife = knifeOnEdge();
    const anvil = atTheAnvil(knife);
    const impact = blowThen(anvil, [{ quarter: true }]);
    // The blow lands on the roll it was released at: on edge, dead.
    expect(strikeOf(impact).blow.energyJ).toBe(0);
    expect(remarkOf(impact)).toBeUndefined();
    // The next frame turns it flat, onto the anvil, as the silence promised.
    anvil.step({});
    expect(anvil.state.hands.rollTargetRad).toBeCloseTo(knife.rollRad + Math.PI / 2, 12);
    expect(onAnvil(anvil.support())).toBe(true);
  });

  it('click then Q Q: the queue stands it on its other edge, and the words are for that edge', () => {
    const knife = knifeOnEdge();
    const anvil = atTheAnvil(knife);
    const impact = blowThen(anvil, [{ quarter: true }, { quarter: true }]);
    expect(remarkOf(impact)).toMatchObject({
      key: SUPPORT_REMARK.unsupported,
      text: 'The end holds the bar up off the face while the bar stands on its edge — lay it flat (Q).',
    });
    anvil.step({});
    expect(anvil.state.hands.rollTargetRad).toBeCloseTo(knife.rollRad + Math.PI, 12);
    expect(anvil.support()).toBe('lifted');
    // Following the words from where the queue left it: one Q, onto the anvil.
    anvil.take({ way: 'layFlat', levelFirst: false, squareFirst: false, onEdge: true });
    expect(onAnvil(anvil.support())).toBe(true);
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
   * a bow if ramped), or spread past both faces (a bulb, as blows on edge leave an end). A blade is drawn flat
   * first, 1.5 times as wide as it is thick, and its end spread past both edges: on edge it stands on that end.
   */
  const bumped = (dropM: number, span: number, kind: 'bump' | 'bow' | 'bulb' | 'blade') => {
    const shape = forge.createStock(STOCK);
    const at = (i: number, j: number, axis: 0 | 1) => (i * BILLET.radial + j) * 2 + axis;
    if (kind === 'blade') {
      for (let i = 0; i < N; i++) for (let j = 0; j < BILLET.radial; j++) {
        shape.section[at(i, j, 0)] *= Math.sqrt(1.5);
        shape.section[at(i, j, 1)] /= Math.sqrt(1.5);
      }
    }
    for (let k = 0; k < span; k++) {
      const i = N - 1 - k;
      if (kind === 'bulb' || kind === 'blade') {
        const axis = kind === 'bulb' ? 1 : 0;
        const grow = 1 + dropM / (STOCK.thicknessM / 2);
        for (let j = 0; j < BILLET.radial; j++) shape.section[at(i, j, axis)] *= grow;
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
      const kind = (['bump', 'bow', 'bulb', 'blade'] as const)[Math.floor(random() * 4)]!;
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
      // Laying it flat is offered only for a bar on edge (round 3).
      expect(advice.onEdge, `trial ${trial}`).toBe(lieOf(shape, grip, at, rollRad) === 'edge');
      if (advice.way === 'layFlat') expect(advice.onEdge).toBe(true);
      anvil.take(advice);
      expect(onAnvil(anvil.support()), `trial ${trial}: ${JSON.stringify(advice)}`).toBe(true);
    }
    expect(cases).toBeGreaterThan(100);
    // Bars off square that must be squared before they turn over (review C1): the case the old test never drew.
    expect(offSquareTurns).toBeGreaterThan(10);
    // The trials reach every way out the keys can take.
    for (const way of ['level', 'turnOver', 'layFlat', 'slideHeel', 'otherEnd'] as const) expect(seen.get(way) ?? 0, way).toBeGreaterThan(0);
  });
});

it('the hung threshold mirrors the forge: a station hovering past it takes less than its whole share', () => {
  expect(REACH_FULL_M).toBe(SUPPORT.reachFullM);
});
