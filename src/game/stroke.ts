/**
 * A push-pull stroke with a hand tool (hacksaw, file, stone, strop, brace): the tool travels forward while LMB is
 * held and cuts only on that push; releasing lifts it for the return. Holding at the end of the stroke does
 * nothing, so steady full strokes in a rhythm cut best. Pure rule.
 */

export const STROKE = {
  /** Full strokes per second while pushing. */
  pushRate: 1.6,
  /** Full strokes per second on the return. */
  returnRate: 2.5,
} as const;

export interface StrokeState {
  /** 0 = drawn back, 1 = at the far end. */
  travel01: number;
  /** `push`: cutting forward. `spent`: held at the end, waiting for a release. `back`: lifted, returning or resting. */
  phase: 'back' | 'push' | 'spent';
  /** Forward travel delivered by the push in progress. */
  delivered01: number;
}

export const restingStroke: StrokeState = { travel01: 0, phase: 'back', delivered01: 0 };

export interface StrokeStep {
  state: StrokeState;
  /** A push ended this frame (released, or reached the end): the forward travel it delivered, 0..1. */
  ended: number | null;
}

export function stepStroke(state: StrokeState, held: boolean, dtS: number): StrokeStep {
  if (state.phase === 'push') {
    if (!held) return { state: { ...state, phase: 'back', delivered01: 0 }, ended: state.delivered01 };
    const travel01 = Math.min(1, state.travel01 + STROKE.pushRate * dtS);
    const delivered01 = state.delivered01 + (travel01 - state.travel01);
    if (travel01 >= 1) return { state: { travel01, phase: 'spent', delivered01: 0 }, ended: delivered01 };
    return { state: { travel01, phase: 'push', delivered01 }, ended: null };
  }
  if (state.phase === 'spent' && held) return { state, ended: null };
  const back = Math.max(0, state.travel01 - STROKE.returnRate * dtS);
  // A new push starts wherever the tool is on its return.
  if (held && state.phase === 'back') return { state: { travel01: state.travel01, phase: 'push', delivered01: 0 }, ended: null };
  return { state: { travel01: back, phase: 'back', delivered01: 0 }, ended: null };
}
