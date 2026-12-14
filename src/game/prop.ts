/**
 * What holds the bar off the anvil, and a way out the solver has checked (docs/16 1a, A1). Pure, like the contact
 * solver it asks.
 *
 * A blow can only spread an end past both faces; it never moves an underside (`forge/strike.ts`). Once a spread or
 * one-sided end stands below the bar's line in some roll, the rigid bar rests on it, and everything more than a
 * face width from it is `lifted`: the tongs hold it up and no tilt in reach lays it down (the replay's sword and
 * chisel). So a dead blow names the rest that props the bar, then tries the ways out in order of effort and names
 * the first that puts the aim on the anvil.
 */
import type { AnvilGeometry } from '../contracts/anvil';
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import type { BarContact, BarPose } from '../contracts/handling';
import type { Grip } from '../contracts/workpiece';
import { newContact, slabSpans, solveContact, strikeSupport, type StrikeSupport } from './contact';
import { otherEnd } from './grip';
import { HAMMERING } from './hammering';
import { isSquareRoll } from './hands';
import { lieOf } from './lie';
import { REACH } from './pose';

const N = BILLET.stations;
const QUARTER = Math.PI / 2;

/**
 * A hung station hovering more than this over the anvil (m) takes less than its whole share of a blow: it is
 * forged in the air. Mirrors `forge/tuning.ts` SUPPORT.reachFullM, which this layer may not import; a test holds
 * them equal.
 */
export const REACH_FULL_M = 0.003;

/** A prop this close to the free end (m) is "the end". */
export const PROP_AT_END_M = 0.03;

/** Where the aim lands on the anvil: the blow forges it, or first sets the bar down onto it. */
const ON_ANVIL: ReadonlySet<StrikeSupport> = new Set<StrikeSupport>(['touching', 'bridged', 'spanning', 'proud']);
export const onAnvil = (support: StrikeSupport): boolean => ON_ANVIL.has(support);

export interface Prop {
  /** The resting station nearest the aim toward the free end. */
  station: number;
  /** How far along the bar it lies from the aim (m). */
  awayM: number;
  /** How far it lies from the free end (m). */
  fromFreeEndM: number;
}

const near = new Float64Array(N);
const far = new Float64Array(N);

/**
 * The rest that holds station `at` up: the resting station nearest it toward the free end, or null when the bar
 * rests nowhere past it. No solve: it reads the contact as it is.
 */
export function propOf(shape: Readonly<BilletShape>, grip: Readonly<Grip>, contact: Readonly<BarContact>, at: number): Prop | null {
  const length = slabSpans(shape, grip, near, far);
  const mid = (i: number) => (near[i]! + far[i]!) / 2;
  let best: Prop | null = null;
  for (let i = 0; i < N; i++) {
    if (!(contact.contact01[i]! > 0)) continue;
    const awayM = mid(i) - mid(at);
    if (awayM > 0 && (!best || awayM < best.awayM)) best = { station: i, awayM, fromFreeEndM: length - far[i]! };
  }
  return best;
}

/**
 * The ways out, in order of effort:
 * - `level`: X, or the tongs lowered (only when the tong end is up);
 * - `turnOver`: Q twice, so the propping side faces up;
 * - `layFlat`: Q once, for a bar on edge, when the prop stands proud of that edge but not of the face;
 * - `slideHeel`: D held until the prop hangs past the heel;
 * - `otherEnd`: G, so the prop is by the tongs;
 * - `dressEnd`: none of those, so the prop itself must come down: strike it flat, turn it over, strike it again.
 */
export type WayOut = 'level' | 'turnOver' | 'layFlat' | 'slideHeel' | 'otherEnd' | 'dressEnd';

export interface WayOutAdvice {
  way: WayOut;
  /** The tong end is up: the later ways are judged with the bar levelled first. */
  levelFirst: boolean;
  /**
   * The bar is off square (review C1): the first Q only squares it, so turning it over from here takes a Q more.
   * X squares it too, so after a level it needs no word. Judged on the roll the hand asks for, as Q is.
   */
  squareFirst: boolean;
  /**
   * The bar stands on edge at the aim (round 3 item 1: the knife player, told to slide the bar, never learned it was
   * on its edge). Judged at the quarter the hand asks for, as `lieOf` does; never for a bar near square in section.
   */
  onEdge: boolean;
}

const trial = newContact();

/**
 * The first way out that puts the aim at `at` (a station, the same piece of metal whichever end is held) on the
 * anvil, judged by the solver itself. At most five solves; call it only for a blow that cannot reach the anvil.
 * `rollRad` is the roll the bar is shown and struck at, `rollTargetRad` the one the hand asks for, which Q reads.
 */
export function wayOut(
  shape: Readonly<BilletShape>,
  grip: Readonly<Grip>,
  pose: Readonly<BarPose>,
  rollRad: number,
  anvil: AnvilGeometry,
  at: number,
  rollTargetRad = rollRad,
): WayOutAdvice {
  const works = (g: Readonly<Grip>, p: Readonly<BarPose>, roll: number) =>
    onAnvil(strikeSupport(shape, g, p, solveContact(shape, g, p, roll, anvil, trial), at));
  // X levels the tilt and squares the roll; Q squares an off-square bar, and turns a square one a quarter.
  const square = Math.round(rollTargetRad / QUARTER) * QUARTER;
  const levelFirst = pose.tiltRad > 0;
  const squareFirst = !isSquareRoll(rollTargetRad);
  const onEdge = lieOf(shape, grip, at, rollTargetRad) === 'edge';
  const advice = (way: WayOut): WayOutAdvice => ({ way, levelFirst, squareFirst, onEdge });
  const level: BarPose = { ...pose, tiltRad: 0 };
  const base = levelFirst ? level : pose;
  const roll = levelFirst ? square : rollRad;
  if (levelFirst && works(grip, level, square)) return advice('level');
  if (works(grip, base, square + Math.PI)) return advice('turnOver');
  // On edge, a quarter turn (Q, once the bar is square) lays it on a face: an end spread past both edges by blows on
  // the edge need not stand proud of the faces.
  if (onEdge && works(grip, base, square + QUARTER)) return advice('layFlat');
  if (base.x < REACH.x[1] && works(grip, { ...base, x: REACH.x[1] }, roll)) return advice('slideHeel');
  // Taken by the other end, an aim inside the new bite is moved clear of the jaws (`moveAim`): not this station.
  const length = slabSpans(shape, grip, near, far);
  const clearOfJaws = length - (near[at]! + far[at]!) / 2 > grip.fromEndM + HAMMERING.jawClearM;
  if (clearOfJaws && works(otherEnd(grip), base, roll)) return advice('otherEnd');
  return advice('dressEnd');
}

/** The prop in words, as the subject of a sentence: "The end", or a high spot short of it. */
export function propWords(prop: Readonly<Prop> | null): string {
  if (!prop || prop.fromFreeEndM <= PROP_AT_END_M) return 'The end';
  return `A high spot ${Math.round(prop.fromFreeEndM * 100)} cm from the end`;
}
