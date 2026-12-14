/** Single-action leather bellows: air is delivered only while the handle travels down. */

/**
 * Said once, the first time the game is resumed. docs/18 U13: the white-gold is the coals' heart, not the bar's target,
 * which is orange to yellow (the hearth label's "forging heat").
 */
export const BELLOWS_NOTE =
  "A note on the bellows post: “Pump slow and steady till the coals' heart glows white-gold; the bar is ready at orange to yellow.”";

export const BELLOWS = {
  /** Handle travel per second, in full strokes. */
  pressRate: 2.8,
  riseRate: 3.5,
  /** Airflow produced per full stroke per second. 0.9 strokes/s gives a good 0.68 (the mean flow is independent of smoothingS). */
  flowPerStrokeRate: 0.77,
  /** The leather and the fire even out the pulses over roughly this long (s): one stroke keeps blowing (docs/15 F5). */
  smoothingS: 3,
} as const;

export interface BellowsState {
  /** 0 = raised, 1 = fully pressed */
  position01: number;
  /** Smoothed delivery, as in the sim 'airflow' command. */
  flow01: number;
}

export const restingBellows: BellowsState = { position01: 0, flow01: 0 };

export function stepBellows(state: BellowsState, pressing: boolean, dtS: number): BellowsState {
  const position01 = pressing
    ? Math.min(1, state.position01 + BELLOWS.pressRate * dtS)
    : Math.max(0, state.position01 - BELLOWS.riseRate * dtS);
  const delivered = Math.max(0, position01 - state.position01);
  const decay = Math.exp(-dtS / BELLOWS.smoothingS);
  const flow01 = state.flow01 * decay + (delivered * BELLOWS.flowPerStrokeRate) / BELLOWS.smoothingS;
  return { position01, flow01: flow01 < 0.005 ? 0 : flow01 };
}
