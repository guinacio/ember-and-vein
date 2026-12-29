/**
 * The centre line of a bent bar (docs/04 §8.3). `game/spine.ts` has the same function, because neither layer may import the
 * other; `tests/anvil-bends.test.ts` holds the two together.
 */
import type { BilletShape } from '../contracts/billet';
import { N } from './shape';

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

/** `bend` after stations moved: each new joint keeps the turn of the old joint it stands on; slabs split from one are straight. */
export function bendThrough(shape: Readonly<BilletShape>, source: Uint8Array): Float32Array | undefined {
  if (!shape.bend) return undefined;
  const out = new Float32Array(N * 2);
  for (let i = 1; i < N; i++) {
    // Joints between the two stations that are now side by side: their turns add up where stations were taken out.
    for (let j = source[i - 1]! + 1; j <= source[i]!; j++) {
      out[2 * i] = out[2 * i]! + shape.bend[2 * j]!;
      out[2 * i + 1] = out[2 * i + 1]! + shape.bend[2 * j + 1]!;
    }
  }
  return out;
}

/** Up, for a bar held by `held` and rolled so that (nu, nv) is up at that end, in the frame of station `i`: along, v and u. */
export function upAt(spine: Spine, i: number, held: 'tang' | 'tip', nu: number, nv: number): [number, number, number] {
  const { m } = spine;
  const e = held === 'tip' ? (N - 1) * 9 : 0;
  const up = [0, 1, 2].map((a) => (held === 'tip' ? m[e + 3 + a]! * nv + m[e + 6 + a]! * nu : [0, nv, nu][a]!));
  const dot = (k: number) => m[k]! * up[0]! + m[k + 1]! * up[1]! + m[k + 2]! * up[2]!;
  return [dot(i * 9), dot(i * 9 + 3), dot(i * 9 + 6)];
}
