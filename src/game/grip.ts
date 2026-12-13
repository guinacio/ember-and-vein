/** Which end the tongs hold, and what that means for the part of the bar a holder reaches. */
import type { Grip } from '../contracts/workpiece';

/** Today's only grip: the tongs bite the very end of the tang. */
export const TANG_GRIP: Readonly<Grip> = { end: 'tang', fromEndM: 0 };

/**
 * The span of the bar, as fractions from the tang, that lies past a holder whose edge is `held01` of the bar
 * from the held end: the free part that reaches into the coals, over the anvil face or into the water.
 * Coverage is measured from the free end, so it follows the grip.
 * M1 decides how moving the tongs up the bar (`fromEndM`) moves that edge; M0 never sets it.
 */
export function freeSpan(grip: Readonly<Grip>, held01: number): { from01: number; to01: number } {
  return grip.end === 'tang' ? { from01: held01, to01: 1 } : { from01: 0, to01: 1 - held01 };
}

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
