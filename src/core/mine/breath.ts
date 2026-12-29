/** What the air does to a flame and to a person (docs/03 §6). The lamp says it first. */

/** Oxygen (%) at which the flame changes, and at which it goes out. */
export const AIR = { fresh: 19.5, stale: 17.5, foul: 15.5, relight: 16.5 } as const;

const between = (v: number, low: number, high: number) => Math.min(1, Math.max(0, (v - low) / (high - low)));

export interface Flame {
  height01: number;
  /** Orange, sooty and unsteady. */
  sooty01: number;
  /** Light it gives, against a good flame. */
  light01: number;
}

/** Tall and steady; a quarter shorter and sooty; a small bead; out. It changes a little before each mark, so that it warns. */
export function flameIn(oxygen: number): Flame {
  if (oxygen < AIR.foul) return { height01: 0, sooty01: 1, light01: 0 };
  const good = between(oxygen, AIR.fresh, AIR.fresh + 0.9), fair = between(oxygen, AIR.stale, AIR.fresh), poor = between(oxygen, AIR.foul, AIR.stale);
  return {
    height01: 0.2 + 0.15 * poor + 0.4 * fair + 0.25 * good,
    sooty01: 1 - 0.35 * fair - 0.65 * good,
    // Light to 2 m on the bead, against 5 m.
    light01: 0.1 + 0.08 * poor + 0.42 * fair + 0.4 * good,
  };
}

/** How hard the player breathes, and how far the edges of the view have closed. Smoke chokes as thin air does. */
export function bodyIn(oxygen: number, smoke01: number): { breath01: number; edges01: number } {
  const thin = 1 - between(oxygen, AIR.foul - 0.5, AIR.fresh), choked = between(smoke01, 0.25, 1);
  return { breath01: Math.max(thin, 0.7 * choked), edges01: Math.max(1 - between(oxygen, AIR.foul - 1, AIR.stale), 0.45 * choked) };
}
