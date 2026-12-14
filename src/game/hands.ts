/**
 * The smith's hold on the bar: its roll in the tongs, and how far it is drawn back in the coals. It belongs to the
 * hand, not to a station: a piece carried away from the anvil keeps its roll, and every station reads it.
 */

const QUARTER = Math.PI / 2;
/** Within this of a quarter turn (rad), the bar counts as square. */
const SQUARE_RAD = 0.03;

/** Deepest the bar goes into the coals: the tongs stay this much stock from the rim, as they always have. */
export const HEARTH_HELD_M = 0.105;
/** The bar never comes out of the fire further than leaving this much in it (m). */
export const HEARTH_MIN_DEPTH_M = 0.03;

export interface HandsState {
  /** Roll the hand asks for (rad), continuous. */
  rollTargetRad: number;
  /** Roll the bar is shown at (rad), easing toward the target. Blows use this one: what you see is what you hit. */
  rollRad: number;
  /** How far the bar is drawn back from its deepest in the hearth (m). */
  hearthDrawM: number;
}

export const restingHands: HandsState = { rollTargetRad: 0, rollRad: 0, hearthDrawM: 0 };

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
  Math.max(0, lengthM - HEARTH_HELD_M - biteM - HEARTH_MIN_DEPTH_M);

/**
 * How far back from its resting depth the bar actually sits in the hearth (m): the hand's draw, within reach for
 * this bar and bite. Below 0 when a short bar held far up must go deeper than its resting depth to keep
 * HEARTH_MIN_DEPTH_M in the coals. The heat (`placementFor`) and the drawn bar (the rig) both use this.
 */
export const hearthDrawFor = (drawM: number, lengthM: number, biteM = 0): number =>
  Math.min(Math.max(drawM, 0), lengthM - HEARTH_HELD_M - biteM - HEARTH_MIN_DEPTH_M);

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
  lengthM - HEARTH_HELD_M - biteM - hearthDrawFor(drawM, lengthM, biteM);

/** Push the bar deeper (negative) or draw it back (positive) in the coals. */
export const slideInHearth = (state: HandsState, deltaM: number, lengthM: number, biteM = 0): HandsState =>
  ({ ...state, hearthDrawM: Math.max(0, Math.min(maxHearthDrawM(lengthM, biteM), state.hearthDrawM + deltaM)) });
