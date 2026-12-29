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
  /**
   * docs/18 H4: a press commits the downstroke. The handle goes on down to the bottom whatever the hold; only once it
   * is there does letting go (or holding on) matter.
   */
  stroking: boolean;
  /** The hand was on the lever last frame: a press is the frame it comes on. */
  held: boolean;
  /** Round 6 F6: a press that came while the handle was still moving. It is the next stroke, never lost. */
  queued: boolean;
}

export const restingBellows: BellowsState = { position01: 0, flow01: 0, stroking: false, held: false, queued: false };

/**
 * One frame of the bellows. `pressing` is the hand on the lever (LMB held). A press starts a full downstroke that
 * finishes even if the button comes up at once (an 80 ms click is a whole stroke, not a fifth of one); at the bottom
 * the handle stays down while held and rises once let go.
 *
 * Round 6 F6: a press that finds the handle still moving waits for the next stroke, which then follows with no pause at
 * the bottom. So clicking faster than the handle can travel, about 1.56 strokes a second, always works it as fast as
 * it goes, and blows more air than the coals can burn: the sim's cold blast. Before, how much such clicking blew hung on
 * how the clicks fell against the handle, and at 8 a second it came out near the hottest fire there is.
 */
export function stepBellows(state: BellowsState, pressing: boolean, dtS: number): BellowsState {
  let { stroking, queued } = state;
  if (pressing && !state.held) queued = true;
  if (queued && !stroking && state.position01 <= 0) {
    stroking = true;
    queued = false;
  }
  const rests = pressing && !queued && state.position01 >= 1;
  const position01 = stroking || rests
    ? Math.min(1, state.position01 + BELLOWS.pressRate * dtS)
    : Math.max(0, state.position01 - BELLOWS.riseRate * dtS);
  const delivered = Math.max(0, position01 - state.position01);
  const decay = Math.exp(-dtS / BELLOWS.smoothingS);
  const flow01 = state.flow01 * decay + (delivered * BELLOWS.flowPerStrokeRate) / BELLOWS.smoothingS;
  return { position01, flow01: flow01 < 0.005 ? 0 : flow01, stroking: stroking && position01 < 1, held: pressing, queued };
}
