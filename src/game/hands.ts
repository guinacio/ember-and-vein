/**
 * The smith's hold on the bar: its roll in the tongs, and how far it is drawn back in the coals. It belongs to the
 * hand, not to a station: a piece carried away from the anvil keeps its roll, and every station reads it.
 */
import { IMMERSION_FROM, OIL_REACH_M, STOCK } from '../contracts/constants';

const QUARTER = Math.PI / 2;
/** Within this of a quarter turn (rad), the bar counts as square. */
const SQUARE_RAD = 0.03;

/**
 * Deepest an ordinary bar goes into the coals: the tongs stay this much stock from the rim, as they always have. It is
 * also the stand-off the hearth anchor rests the bar at, which the rig draws from.
 */
export const HEARTH_HELD_M = 0.105;
/** The bar never comes out of the fire further than leaving this much in it (m). */
export const HEARTH_MIN_DEPTH_M = 0.03;
/** docs/18 H2: the least bar the tongs' jaws keep between the bite and the coals (m). */
export const JAW_CLEAR_M = 0.035;
/** docs/18 H2: a short bar keeps this share of its free length out of the coals, down to `JAW_CLEAR_M`. */
const SHORT_STAND_OFF01 = 0.5;

/**
 * docs/18 H2: how much bar the tongs keep between their bite and the coals at the bar's deepest (m). An ordinary bar
 * (more than 21 cm free of the bite) keeps `HEARTH_HELD_M`, as it always has; a short one keeps half its free length,
 * never less than the jaws' `JAW_CLEAR_M`, so a short sawn bar is not held out of the fire by a stock bar's reach.
 */
export const hearthStandOffM = (lengthM: number, biteM = 0): number =>
  Math.min(HEARTH_HELD_M, Math.max(JAW_CLEAR_M, SHORT_STAND_OFF01 * (lengthM - biteM)));

export interface HandsState {
  /** Roll the hand asks for (rad), continuous. */
  rollTargetRad: number;
  /** Roll the bar is shown at (rad), easing toward the target. Blows use this one: what you see is what you hit. */
  rollRad: number;
  /** How far the bar is drawn back from its deepest in the hearth (m). */
  hearthDrawM: number;
  /**
   * docs/18 Q1: how much of the bar the hand holds under the water or the oil (m from the free end), or null for a full
   * dip, as deep as the tongs allow (absent reads the same). Each dip starts full (`dipFull`).
   */
  quenchDepthM?: number | null;
}

export const restingHands: HandsState = { rollTargetRad: 0, rollRad: 0, hearthDrawM: 0, quenchDepthM: null };

/** Roll the bar by `rad`, continuously. */
export const rollBy = (state: HandsState, rad: number): HandsState =>
  rad === 0 ? state : { ...state, rollTargetRad: state.rollTargetRad + rad };

/** Whole quarter turns nearest the asked-for roll. */
export const quarterTurnsOf = (state: HandsState): number => Math.round(state.rollTargetRad / QUARTER);

/** A roll (rad) that lies on a quarter turn: Q turns such a bar a quarter, and only squares any other. */
export const isSquareRoll = (rad: number): boolean => Math.abs(rad - Math.round(rad / QUARTER) * QUARTER) <= SQUARE_RAD;

/** The asked-for roll lies on a quarter turn. */
export const isSquare = (state: HandsState): boolean => isSquareRoll(state.rollTargetRad);

/** Q: square the bar to the nearest quarter turn; when it already is, turn it a quarter further. */
export const snapQuarter = (state: HandsState): HandsState =>
  ({ ...state, rollTargetRad: (quarterTurnsOf(state) + (isSquare(state) ? 1 : 0)) * QUARTER });

/** Square the bar to the nearest quarter turn. */
export const squareUp = (state: HandsState): HandsState => ({ ...state, rollTargetRad: quarterTurnsOf(state) * QUARTER });

/** Roll the bar by whole quarter turns from where it is squared. */
export const turnBar = (state: HandsState, quarters: number): HandsState =>
  ({ ...state, rollTargetRad: (quarterTurnsOf(state) + quarters) * QUARTER });

/** One frame of easing toward the asked-for roll. Exact exponential decay, so it does not depend on the frame rate. */
export function settleRoll(state: HandsState, dtS: number): HandsState {
  const rollRad = state.rollRad + (state.rollTargetRad - state.rollRad) * (1 - Math.exp(-dtS * 18));
  return { ...state, rollRad };
}

/** The bar shows the roll the hand asked for, so a plan drawn on screen is the one applied. */
export const rollSettled = (state: HandsState): boolean => !(Math.abs(state.rollRad - state.rollTargetRad) > SQUARE_RAD);

/** The furthest the bar can be drawn back on a bar this long held `biteM` up from its end. */
export const maxHearthDrawM = (lengthM: number, biteM = 0): number =>
  Math.max(0, lengthM - hearthStandOffM(lengthM, biteM) - biteM - HEARTH_MIN_DEPTH_M);

/**
 * How far back from its deepest (`hearthStandOffM`) the bar actually sits in the hearth (m): the hand's draw, within
 * reach for this bar and bite. Below 0 when a very short bar held far up must go deeper still to keep
 * HEARTH_MIN_DEPTH_M in the coals. The heat (`placementFor`) and the drawn bar (the rig) both read it through
 * `hearthHeldOutM`.
 */
export const hearthDrawFor = (drawM: number, lengthM: number, biteM = 0): number =>
  Math.min(Math.max(drawM, 0), lengthM - hearthStandOffM(lengthM, biteM) - biteM - HEARTH_MIN_DEPTH_M);

/** The bar between the tongs' bite and the coals (m): the stand-off and the hand's draw. */
export const hearthHeldOutM = (drawM: number, lengthM: number, biteM = 0): number =>
  hearthStandOffM(lengthM, biteM) + hearthDrawFor(drawM, lengthM, biteM);

/**
 * How far back the rig sets the bar from where the hearth anchor rests it (`HEARTH_HELD_M` out of the coals); below 0
 * a short bar goes deeper than the anchor's rest.
 */
export const hearthRigDrawM = (drawM: number, lengthM: number, biteM = 0): number =>
  hearthHeldOutM(drawM, lengthM, biteM) - HEARTH_HELD_M;

/** The stored draw brought within reach after the bar or the bite changed. */
export const fitHearthDraw = (state: HandsState, lengthM: number, biteM = 0): HandsState => {
  const drawM = Math.max(0, Math.min(maxHearthDrawM(lengthM, biteM), state.hearthDrawM));
  return drawM === state.hearthDrawM ? state : { ...state, hearthDrawM: drawM };
};

/**
 * Replay fix H1 (docs/16): each time the bar is buried it goes in at full depth. A draw is for the heat it was made
 * in; carried over, one wrong scroll cost a player three reheats.
 */
export const buryInHearth = (state: HandsState): HandsState => (state.hearthDrawM === 0 ? state : { ...state, hearthDrawM: 0 });

/** How much of the bar lies in the coals (m): what `placementFor` heats and the rig draws. */
export const lengthInFireM = (drawM: number, lengthM: number, biteM = 0): number =>
  lengthM - biteM - hearthHeldOutM(drawM, lengthM, biteM);

/** Push the bar deeper (negative) or draw it back (positive) in the coals. */
export const slideInHearth = (state: HandsState, deltaM: number, lengthM: number, biteM = 0): HandsState =>
  ({ ...state, hearthDrawM: Math.max(0, Math.min(maxHearthDrawM(lengthM, biteM), state.hearthDrawM + deltaM)) });

/** docs/18 Q1: the two baths a bar is dipped in tip-first. */
export type DipMedium = 'water' | 'oil';
/** The shallowest dip the hand holds (m under). */
export const DIP_MIN_M = 0.01;

/**
 * docs/18 Q1: how much of the bar goes under at a full tip-first dip (m): all of it past the tongs, which stay at the
 * rim a stock bar's IMMERSION_FROM out, and in the oil no more than the pot's OIL_REACH_M. What `placementFor` has
 * always put under.
 */
export function fullDipM(medium: DipMedium, lengthM: number, biteM = 0): number {
  const under = Math.max(0, lengthM - IMMERSION_FROM[medium] * STOCK.lengthM - biteM);
  return medium === 'oil' ? Math.min(under, OIL_REACH_M) : under;
}

/** The bar under the bath (m) at the hand's depth: never deeper than a full dip, never shallower than DIP_MIN_M. */
export const dipUnderM = (depthM: number | null | undefined, medium: DipMedium, lengthM: number, biteM = 0): number => {
  const full = fullDipM(medium, lengthM, biteM);
  return depthM === null || depthM === undefined ? full : Math.min(full, Math.max(Math.min(DIP_MIN_M, full), depthM));
};

/** How far the hand holds the bar up out of a full dip (m): what the rig lifts it by along the bath's anchor. */
export const dipLiftM = (depthM: number | null | undefined, medium: DipMedium, lengthM: number, biteM = 0): number =>
  fullDipM(medium, lengthM, biteM) - dipUnderM(depthM, medium, lengthM, biteM);

/** Q1: each dip starts as deep as the tongs allow, as each bury does (`buryInHearth`). */
export const dipFull = (state: HandsState): HandsState => (state.quenchDepthM === null || state.quenchDepthM === undefined ? state : { ...state, quenchDepthM: null });

/**
 * docs/18 review: the dip a save was written at (`SaveGame.hold`), back in the hand on load, so the first placement,
 * the rig and the prompt hold the bar as it was left. No hold (an older save, or not in a bath) is a full dip.
 */
export const holdDip = (state: HandsState, hold: { quenchDepthM: number | null } | undefined): HandsState =>
  hold?.quenchDepthM === null || hold?.quenchDepthM === undefined ? dipFull(state) : { ...state, quenchDepthM: hold.quenchDepthM };

/** Push the bar deeper (positive) or lift it (negative) in the bath. A dip back at full depth is a full dip again. */
export function slideInDip(state: HandsState, deltaM: number, medium: DipMedium, lengthM: number, biteM = 0): HandsState {
  const full = fullDipM(medium, lengthM, biteM);
  const next = Math.min(full, Math.max(Math.min(DIP_MIN_M, full), dipUnderM(state.quenchDepthM, medium, lengthM, biteM) + deltaM));
  return { ...state, quenchDepthM: next >= full - 1e-9 ? null : next };
}
