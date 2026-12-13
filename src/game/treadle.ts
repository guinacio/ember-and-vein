/**
 * The grindstone's treadle: like the bellows, it is driven by a rhythm. Each push of the pedal adds speed to the
 * wheel, which runs down by itself and faster when a piece is pressed to it. Pure rule.
 */

export const TREADLE = {
  /** Pedal travel per second, in full strokes. */
  pressRate: 3,
  riseRate: 3,
  /** Wheel speed (0..1 of a brisk 3 m/s rim) added per full pedal stroke. */
  speedPerStroke: 0.16,
  /** The wheel runs down with this time constant (s). */
  spinDownS: 5,
  /** Extra run-down per newton pressed against the rim, per second. */
  loadPerN: 0.002,
  maxSpeed01: 1.2,
} as const;

export interface TreadleState {
  /** 0 = up, 1 = trodden down. */
  pedal01: number;
  /** Rim speed as a fraction of 3 m/s. */
  speed01: number;
}

export const restingTreadle: TreadleState = { pedal01: 0, speed01: 0 };

export function stepTreadle(state: TreadleState, pressing: boolean, loadN: number, dtS: number): TreadleState {
  const pedal01 = pressing
    ? Math.min(1, state.pedal01 + TREADLE.pressRate * dtS)
    : Math.max(0, state.pedal01 - TREADLE.riseRate * dtS);
  const delivered = Math.max(0, pedal01 - state.pedal01);
  const decay = Math.exp(-dtS * (1 / TREADLE.spinDownS + Math.max(0, loadN) * TREADLE.loadPerN));
  const speed01 = Math.min(TREADLE.maxSpeed01, state.speed01 * decay + delivered * TREADLE.speedPerStroke);
  return { pedal01, speed01: speed01 < 0.003 ? 0 : speed01 };
}
