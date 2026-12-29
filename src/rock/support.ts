/** What holds a loose block up, and whether one loose block carries another (docs/03 §2.3). */
import type { Vec3 } from '../contracts/rock';
import { sidesOf } from './solid';
import { placesOf, sizeOf, type Lying, type Touching } from './tumble';
import { add, distance, inverse, sub, turned } from './vec';

/** A block may hang over what holds it by this much (m), and this much of a slope still pushes up. */
const OVER_M = 0.03, UP = 0.3;
/** Two loose blocks this near touch (m). */
const TOUCH_M = 0.015;

/** Its weight lies between what it touches, and something under its middle pushes it up. */
export function balanced(centre: Vec3, on: readonly Touching[]): boolean {
  if (!on.some(({ at, n }) => n[1] > UP && at[1] < centre[1])) return false;
  const round = on.map(({ at }) => [at[0] - centre[0], at[2] - centre[2]] as const);
  // Inside, if no half turn round the middle is empty.
  const turns = round.map(([x, z]) => Math.atan2(z, x)).sort((a, b) => a - b);
  if (turns.every((a, i) => (i ? a - turns[i - 1]! : a + 2 * Math.PI - turns.at(-1)!) < Math.PI)) return true;
  return round.some(([ax, az], i) => round.some(([bx, bz], j) => {
    if (j > i) return false;
    const [dx, dz] = [bx - ax, bz - az], long = dx * dx + dz * dz, t = long > 0 ? Math.min(1, Math.max(0, -(ax * dx + az * dz) / long)) : 0;
    return Math.hypot(ax + dx * t, az + dz * t) < OVER_M;
  }));
}

/** Something under a loose block carries it: a corner or the middle of a face of one meets the other there, more from above than from beside. */
export function carries(under: Lying, over: Lying): boolean {
  if (distance(under.at, over.at) > sizeOf(under.block!) + sizeOf(over.block!)) return false;
  /** A point of one meets a face of the other that looks up, or down. */
  const meets = (one: Lying, other: Lying, way: 1 | -1) => {
    const { solid } = other.block!, sides = sidesOf(solid), back = inverse(other.turn);
    return placesOf(one).some((place) => {
      const p = add(turned(back, sub(place, other.at)), solid.centre);
      let faces = false;
      for (let i = 0; i < sides.length; i += 4) {
        const depth = sides[i + 3]! - (sides[i]! * p[0] + sides[i + 1]! * p[1] + sides[i + 2]! * p[2]);
        if (depth < -TOUCH_M) return false;
        faces ||= depth < TOUCH_M && turned(other.turn, solid.faces[i >> 2]!.n)[1] * way > UP;
      }
      return faces;
    });
  };
  return meets(over, under, 1) || meets(under, over, -1);
}
