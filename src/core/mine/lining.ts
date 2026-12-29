/** The walls of the old lining (`SITE.adit`), for a body and for what a hand holds. The rock has open space behind them, where nothing is drawn. */
import { SITE } from '../../contracts/site';
import { PLAYER } from '../../game/movement';

const { line, linedToX, widthM } = SITE.adit;
/** The nearest point in the middle of the adit, and how far it is (m). One for all, since this is asked several times a frame. */
const middle = { x: 0, z: 0, farM: 0 };
function toMiddle(x: number, z: number): typeof middle {
  middle.farM = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const farM = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (farM < middle.farM) Object.assign(middle, { x: ax + dx * t, z: az + dz * t, farM });
  }
  return middle;
}

/** A body at (x, z) would stand in the lining's wall or behind it. On the smithy's side of the bend it has the same room. */
export const behindLining = (x: number, z: number): boolean => x < linedToX && toMiddle(x, z).farM > widthM / 2 - PLAYER.radius;

/** Brings what somebody in the adit holds out so far off its walls (m). */
export function keepOffLining(point: { x: number; z: number }, offM: number): void {
  if (point.x < line[0][0] || point.x >= linedToX) return;
  const { x, z, farM } = toMiddle(point.x, point.z), roomM = widthM / 2 - offM;
  if (farM <= roomM) return;
  point.x = x + ((point.x - x) * roomM) / farM;
  point.z = z + ((point.z - z) * roomM) / farM;
}
