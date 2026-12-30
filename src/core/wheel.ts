/**
 * One step per scroll gesture. A touchpad or free-spinning wheel sends a stream of events for a single
 * gesture, so events closer together than `WHEEL_QUIET_MS` belong to the same one.
 */
export const WHEEL_QUIET_MS = 160;

export function createWheelGesture() {
  let lastMs = -Infinity;
  return (deltaY: number, timeMs: number): -1 | 0 | 1 => {
    if (deltaY === 0) return 0;
    const fresh = timeMs - lastMs > WHEEL_QUIET_MS;
    lastMs = timeMs;
    return fresh ? (deltaY > 0 ? 1 : -1) : 0;
  };
}

/** Pixels, lines or pages of scroll per wheel notch, by `WheelEvent.deltaMode`. */
const PER_NOTCH = [100, 3, 1] as const;

/** Scroll travel in wheel notches, for continuous control: a mouse notch is about 1, a trackpad gives fractions. */
export function wheelNotchesOf(deltaY: number, deltaMode: number): number {
  if (!Number.isFinite(deltaY)) return 0;
  return deltaY / (PER_NOTCH[deltaMode as 0 | 1 | 2] ?? PER_NOTCH[0]);
}

/**
 * Wheel notches as whole steps: the tilt (G3), the next cut at the trestles, a quarter turn. Scroll travel adds up frame by
 * frame and whole notches come out, signed, the rest kept for the next frame. `input.wheel()` gives one step per
 * gesture, so notches scrolled closer together than its quiet window, or in the same frame, were lost. A trackpad's
 * fractions add up to steps too.
 */
export function createNotchCounter() {
  let notches = 0;
  return {
    take(delta: number): number {
      if (Number.isFinite(delta)) notches += delta;
      // A hair over the sum keeps 0.8 + 1.2 a whole 2 in floating point.
      const whole = Math.trunc(notches + Math.sign(notches) * 1e-9);
      notches -= whole;
      return whole;
    },
    reset() {
      notches = 0;
    },
  };
}
