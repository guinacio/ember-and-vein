/** Which end the tongs hold, and what that means for the part of the bar a holder reaches. */
import type { Grip } from '../contracts/workpiece';

/** Today's only grip: the tongs bite the very end of the tang. */
export const TANG_GRIP: Readonly<Grip> = { end: 'tang', fromEndM: 0 };

/** How far up the bar the tongs may bite: a share of its length, always leaving this much free. */
export const BITE = { maxShare: 0.4, keepFreeM: 0.06 } as const;

/**
 * The span of the bar, as fractions from the tang, that lies past a holder whose edge is `held01` of the bar
 * from the held end: the free part that reaches into the coals, over the anvil face or into the water.
 * Coverage is measured from the free end, so it follows the grip.
 */
export function freeSpan(grip: Readonly<Grip>, held01: number): { from01: number; to01: number } {
  return grip.end === 'tang' ? { from01: held01, to01: 1 } : { from01: 0, to01: 1 - held01 };
}

/**
 * Metres from the held end of a point `atM` metres from the tang, and back: the map is its own inverse.
 * Material positions stay "from the tang" everywhere; handling works from the tongs.
 */
export const fromHeld = (grip: Readonly<Grip>, lengthM: number, atM: number): number =>
  grip.end === 'tang' ? atM : lengthM - atM;

/** The furthest up the bar the tongs may bite on a bar this long. */
export const maxBiteM = (lengthM: number): number => Math.max(0, Math.min(BITE.maxShare * lengthM, lengthM - BITE.keepFreeM));

/** The same hold on the other end of the bar. */
export const otherEnd = (grip: Readonly<Grip>): Grip => ({ end: grip.end === 'tang' ? 'tip' : 'tang', fromEndM: grip.fromEndM });

/**
 * M5: the span of the bar, as fractions from the tang, that lies between `fromM` and `toM` from the held end
 * (clipped to the bar): what a surface of fixed size under the bar touches, such as the temper plate.
 */
export function heldWindow(
  grip: Readonly<Grip>, fromM: number, toM: number, lengthM: number,
): { from01: number; to01: number } {
  const near = Math.min(1, fromM / lengthM);
  const far = Math.min(1, toM / lengthM);
  return grip.end === 'tang' ? { from01: near, to01: far } : { from01: 1 - far, to01: 1 - near };
}
