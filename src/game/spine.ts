/**
 * The centre line of a bent bar (docs/04 §8.3), and the bar's points as the hand holds it. `forge/spine.ts` has the same
 * `spineOf`, because neither layer may import the other; `tests/anvil-bends.test.ts` holds the two together.
 */
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import type { Grip } from '../contracts/workpiece';

const N = BILLET.stations;

/** Rz(bu) then Ry(-bv) on the frame at `m[k..]`, columns x (along the bar), y (= v) and z (= u). */
function turn(m: Float64Array, k: number, bu: number, bv: number): void {
  const cu = Math.cos(bu), su = Math.sin(bu), cv = Math.cos(bv), sv = Math.sin(bv);
  for (let a = 0; a < 3; a++) {
    const x = m[k + a]!, y = m[k + 3 + a]!, z = m[k + 6 + a]!;
    const along = cu * x + su * y;
    m[k + a] = cv * along + sv * z;
    m[k + 3 + a] = cu * y - su * x;
    m[k + 6 + a] = cv * z - sv * along;
  }
}

/**
 * The bar's centre line: where each slab begins (`at`, xyz, one more than there are stations) and the frame it lies in
 * (`m`, nine numbers: the directions along the bar, of v and of u), in the tang's own frame. A joint turns before its
 * slab, by `BilletShape.bend`: the first toward +v, the second toward +u.
 */
export interface Spine {
  at: Float64Array;
  m: Float64Array;
}
export const newSpine = (): Spine => ({ at: new Float64Array((N + 1) * 3), m: new Float64Array(N * 9) });

export function spineOf(shape: Readonly<BilletShape>, out: Spine = newSpine()): Spine {
  const { at, m } = out;
  at.fill(0, 0, 3);
  for (let i = 0; i < N; i++) {
    const k = i * 9;
    if (i === 0) m.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    else m.copyWithin(k, k - 9, k);
    const bu = shape.bend?.[2 * i] ?? 0, bv = shape.bend?.[2 * i + 1] ?? 0;
    if (bu !== 0 || bv !== 0) turn(m, k, bu, bv);
    for (let a = 0; a < 3; a++) at[3 * i + 3 + a] = at[3 * i + a]! + m[k + a]! * shape.ds[i]!;
  }
  return out;
}

/** A bar with any turn in it. */
export const isBent = (shape: Readonly<BilletShape>): boolean => shape.bend?.some((b) => b !== 0) ?? false;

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
