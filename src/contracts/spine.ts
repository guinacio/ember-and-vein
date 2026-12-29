/**
 * The centre line of a bent bar (docs/04 §8.3): what `BilletShape.bend` means, in one place for every layer. The forge
 * turns bars by it, the game holds and rests them by it, and the picture is drawn by it.
 */
import type { BilletShape } from './billet';
import { BILLET } from './constants';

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
