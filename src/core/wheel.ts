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
