/** A bent bar's points as the hand holds it (docs/04 §8.3), from its centre line (`contracts/spine.ts`). */
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import { newSpine, spineOf } from '../contracts/spine';
import type { Grip } from '../contracts/workpiece';

const N = BILLET.stations;

/** The bar in its holder's frame: x away from the hand, y up and z across, rolled, whichever end is held. */
export interface HeldBar {
  /** Where slab `i` begins on the tang's side, and the slab's directions along the bar, of v and of u. */
  at: Float64Array;
  m: Float64Array;
}
const spine = newSpine();

export function heldBar(shape: Readonly<BilletShape>, grip: Readonly<Grip>, rollRad: number, out: HeldBar = newSpine()): HeldBar {
  spineOf(shape, spine);
  const c = Math.cos(rollRad), s = Math.sin(rollRad);
  const e = (N - 1) * 9;
  const put = (from: Float64Array, to: Float64Array, k: number, point: boolean) => {
    let x = from[k]!, y = from[k + 1]!, z = from[k + 2]!;
    if (grip.end === 'tip') {
      // Seen from the tip's own frame, turned end for end.
      const { m, at } = spine;
      if (point) {
        x -= at[3 * N]!;
        y -= at[3 * N + 1]!;
        z -= at[3 * N + 2]!;
      }
      const ax = m[e]! * x + m[e + 1]! * y + m[e + 2]! * z;
      const ay = m[e + 3]! * x + m[e + 4]! * y + m[e + 5]! * z;
      const az = m[e + 6]! * x + m[e + 7]! * y + m[e + 8]! * z;
      x = -ax;
      y = ay;
      z = -az;
    }
    to[k] = x;
    to[k + 1] = y * c - z * s;
    to[k + 2] = y * s + z * c;
  };
  for (let i = 0; i <= N; i++) put(spine.at, out.at, 3 * i, true);
  for (let k = 0; k < N * 9; k += 3) put(spine.m, out.m, k, false);
  return out;
}

/** How far the bar turns along its length (rad), up and down or to the side, whichever is more. A crank's two bends do not cancel. */
export function turnOf({ bend }: Readonly<BilletShape>): number {
  let most = 0;
  for (const side of bend ? [0, 1] : []) {
    let now = 0, low = 0, high = 0;
    for (let k = side; k < bend!.length; k += 2) {
      now += bend![k]!;
      low = Math.min(low, now);
      high = Math.max(high, now);
    }
    most = Math.max(most, high - low);
  }
  return most;
}

/** The point (u, v) of slab `i`, `along01` through it from the tang's side, written to `out`. */
export function heldPoint(bar: Readonly<HeldBar>, shape: Readonly<BilletShape>, i: number, along01: number, u: number, v: number, out: number[] = [0, 0, 0]): number[] {
  const k = i * 9, s = along01 * shape.ds[i]!;
  for (let a = 0; a < 3; a++) out[a] = bar.at[3 * i + a]! + bar.m[k + a]! * s + bar.m[k + 3 + a]! * v + bar.m[k + 6 + a]! * u;
  return out;
}

/** The metal from the held end (m) at which a bent bar first reaches `reachM` straight out from the hand; its length if never. */
export function metalAtReach(shape: Readonly<BilletShape>, grip: Readonly<Grip>, reachM: number): number {
  const bar = heldBar(shape, grip, 0);
  let metal = 0;
  for (let n = 0; n < N; n++) {
    const i = grip.end === 'tang' ? n : N - 1 - n;
    const a = bar.at[3 * (grip.end === 'tang' ? i : i + 1)]!, b = bar.at[3 * (grip.end === 'tang' ? i + 1 : i)]!;
    if (b >= reachM && b > a) return metal + shape.ds[i]! * Math.max(0, (reachM - a) / (b - a));
    metal += shape.ds[i]!;
  }
  return metal;
}
