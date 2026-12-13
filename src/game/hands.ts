/**
 * The bar's roll in the tongs. It belongs to the hand, not to a station: a piece carried away from the anvil
 * keeps its roll, and every station reads it.
 */

export interface HandsState {
  /** Roll the hand is asked for, in quarter turns. */
  quarterTurns: number;
  /** Smoothed roll (rad) the bar is shown at, easing toward `quarterTurns`. */
  rollRad: number;
}

export const restingHands: HandsState = { quarterTurns: 0, rollRad: 0 };

/** Roll the bar by whole quarter turns. */
export const turnBar = (state: HandsState, quarters: number): HandsState => ({
  ...state,
  quarterTurns: state.quarterTurns + quarters,
});

/** The roll a blow or a cut uses: the asked-for quarter turns, not the smoothed display. */
export const rollTarget = (state: HandsState): number => (state.quarterTurns * Math.PI) / 2;

/** One frame of easing toward the asked-for roll. */
export function settleRoll(state: HandsState, dtS: number): HandsState {
  const rollRad = state.rollRad + ((state.quarterTurns * Math.PI) / 2 - state.rollRad) * (1 - Math.exp(-dtS * 18));
  return { ...state, rollRad };
}

/** The bar shows the roll the hand asked for, so a plan drawn on screen is the one applied. */
export const rollSettled = (state: HandsState): boolean =>
  !(Math.abs(state.rollRad - state.quarterTurns * Math.PI/2) > .03);
