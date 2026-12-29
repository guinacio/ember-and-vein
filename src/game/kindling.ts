/**
 * The flame of fresh kindling: up within two seconds of the flint, and burnt down in a minute and a half, by when the
 * coals have caught or want the bellows. It is what is seen of a fire being lit; the heat of the bed is the worker's.
 */
const UP_S = 2, FULL_S = 40, DOWN_S = 50;

/** `sinceS`: seconds since the flint was struck. */
export function kindling01(sinceS: number): number {
  const part = Math.min(sinceS / UP_S, 1 - (sinceS - FULL_S) / DOWN_S);
  const t = Math.min(1, Math.max(0, part));
  return t * t * (3 - 2 * t);
}
