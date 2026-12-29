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

/** How the bar is held and laid: with the anvil, all that settles where it rests. */
export interface Stance {
  grip: Readonly<Grip>;
  pose: Readonly<BarPose>;
  rollRad: number;
}

/** A way out as `wayOut` finds it: in words, and as it leaves the bar. */
export interface WayOutFound extends WayOutAdvice {
  /** The bar once the way out is taken, as the solver tried it; null for `dressEnd`, which is blows and not a move. */
  to: Stance | null;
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
): WayOutFound {
  /** The bar held and laid so, if that puts the aim on the anvil. */
  const works = (g: Readonly<Grip>, p: Readonly<BarPose>, roll: number): Stance | null =>
    (onAnvil(strikeSupport(shape, g, p, solveContact(shape, g, p, roll, anvil, trial), at)) ? { grip: g, pose: p, rollRad: roll } : null);
  // X levels the tilt and squares the roll; Q squares an off-square bar, and turns a square one a quarter.
  const square = Math.round(rollTargetRad / QUARTER) * QUARTER;
  const levelFirst = pose.tiltRad > 0;
  const squareFirst = !isSquareRoll(rollTargetRad);
  const onEdge = lieOf(shape, grip, at, rollTargetRad) === 'edge';
  const advice = (way: WayOut, to: Stance | null): WayOutFound => ({ way, levelFirst, squareFirst, onEdge, to });
  const level: BarPose = { ...pose, tiltRad: 0 };
  const base = levelFirst ? level : pose;
  const roll = levelFirst ? square : rollRad;
  let to = levelFirst ? works(grip, level, square) : null;
  if (to) return advice('level', to);
  if ((to = works(grip, base, square + Math.PI))) return advice('turnOver', to);
  // On edge, a quarter turn (Q, once the bar is square) lays it on a face: an end spread past both edges by blows on
  // the edge need not stand proud of the faces.
  if (onEdge && (to = works(grip, base, square + QUARTER))) return advice('layFlat', to);
  if (base.x < REACH.x[1] && (to = works(grip, { ...base, x: REACH.x[1] }, roll))) return advice('slideHeel', to);
  // Taken by the other end, an aim inside the new bite is moved clear of the jaws (`moveAim`): not this station.
  const length = slabSpans(shape, grip, near, far);
  const clearOfJaws = length - (near[at]! + far[at]!) / 2 > grip.fromEndM + HAMMERING.jawClearM;
  if (clearOfJaws && (to = works(otherEnd(grip), base, roll))) return advice('otherEnd', to);
  return advice('dressEnd', null);
}

/** A slide leaves the aim this far inside the end of the face (m). */
const SLIDE_IN_M = 0.02;

/** The key that slides the bar until the aim is over the face again: A toward the horn, D toward the heel. */
export type SlideKey = 'A' | 'D';

/**
 * The shortest slide that brings station `at` back over the face, past an end of which it lies; null when it is over the
 * face already. By the lengths alone, with no solve: whether the bar then rests under the aim is for the solver to say.
 */
export function slideToFace(
  shape: Readonly<BilletShape>, { grip, pose, rollRad }: Readonly<Stance>, anvil: AnvilGeometry, at: number,
): { key: SlideKey; to: Stance } | null {
  slabSpans(shape, grip, near, far);
  const { x0, x1 } = anvil.face;
  const aimX = pose.x + ((near[at]! + far[at]!) / 2) * Math.cos(pose.tiltRad);
  if (aimX >= x0 && aimX <= x1) return null;
  const key = aimX > x1 ? 'A' : 'D';
  const x = pose.x + (key === 'A' ? x1 - SLIDE_IN_M : x0 + SLIDE_IN_M) - aimX;
  return { key, to: { grip, pose: { ...pose, x: Math.max(REACH.x[0], Math.min(REACH.x[1], x)) }, rollRad } };
}

/** The prop in words, as the subject of a sentence: "The end", or a high spot short of it. */
export function propWords(prop: Readonly<Prop> | null): string {
  if (!prop || prop.fromFreeEndM <= PROP_AT_END_M) return 'The end';
  return `A high spot ${Math.round(prop.fromFreeEndM * 100)} cm from the end`;
}
