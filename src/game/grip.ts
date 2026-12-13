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
