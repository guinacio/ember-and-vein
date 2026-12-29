/** What the forge does with a bar's centre line (`contracts/spine.ts`): keep it through a cut, and find which way is up. */
import type { BilletShape } from '../contracts/billet';
import type { Spine } from '../contracts/spine';
import { N } from './shape';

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
