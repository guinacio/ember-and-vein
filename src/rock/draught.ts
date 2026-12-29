/**
 * The draught (docs/03 §6): warm air rises to the higher opening and draws fresh air in at the lower, through every way
 * there is between them. What comes into a length goes out of it again, so the pull between the openings is worked out
 * for all lengths together. It depends on nothing but the open space: no guess is kept from the last time.
 */
import { SIZE, type Lengths } from './lengths';

/** Openings closer in height than this do not draw (m). */
const DRAWS_FROM_M = 2.5;
/** Speed of the draught for a metre of height between two openings, over a metre of way (m/s), and the share a length has of it. */
const DRAWS = 1.6 * 4;
/** The pull is right to this much (m), and no longer than this many rounds are spent on it. */
const RIGHT_TO = 1e-5, ROUNDS = 400;

/** Which lengths the draught goes through, and what is known of them. */
interface Draw { through: Int32Array; at: Int32Array; diagonal: Float64Array; from: Float64Array; first: Int32Array; to: Int32Array; area: Float64Array }

/** What is joined to the highest opening, if a lower one is joined to it too. */
function drawOf({ mouthY, first, to, area }: Lengths): Draw | null {
  const n = mouthY.length;
  let top = -Infinity, low = Infinity;
  for (const y of mouthY) if (y > top) top = y;
  const reached = new Uint8Array(n), queue: number[] = [];
  mouthY.forEach((y, i) => {
    if (y !== top) return;
    reached[i] = 1;
    queue.push(i);
  });
  for (const i of queue) {
    if (mouthY[i]! < low) low = mouthY[i]!;
    for (let k = first[i]!; k < first[i + 1]!; k++) if (!reached[to[k]!]) {
      reached[to[k]!] = 1;
      queue.push(to[k]!);
    }
  }
  if (!(top - low > DRAWS_FROM_M)) return null;
  const through = Int32Array.from(queue.filter((i) => Number.isNaN(mouthY[i]!))).sort(), at = new Int32Array(n).fill(-1);
  through.forEach((i, u) => void (at[i] = u));
  const diagonal = new Float64Array(through.length), from = new Float64Array(through.length), begins = new Int32Array(through.length + 1);
  const next: number[] = [], doors: number[] = [];
  through.forEach((i, u) => {
    for (let k = first[i]!; k < first[i + 1]!; k++) {
      diagonal[u]! += area[k]!;
      if (at[to[k]!]! < 0) {
        from[u]! += area[k]! * mouthY[to[k]!]!;
        continue;
      }
      next.push(at[to[k]!]!);
      doors.push(area[k]!);
    }
    begins[u + 1] = next.length;
  });
  return { through, at, diagonal, from, first: begins, to: Int32Array.from(next), area: Float64Array.from(doors) };
}

/** The pull in each of these lengths (m): the mean of what is round it, by the doorways. Conjugate gradients, helped by an incomplete factor. */
function pullIn({ diagonal, from, first, to, area }: Draw): Float64Array {
  const n = diagonal.length, x = new Float64Array(n), r = Float64Array.from(from), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    d[i] = diagonal[i]!;
    for (let k = first[i]!; k < first[i + 1]!; k++) if (to[k]! < i) d[i]! -= area[k]! ** 2 / d[to[k]!]!;
  }
  const help = () => {
    for (let i = 0; i < n; i++) {
      let sum = r[i]!;
      for (let k = first[i]!; k < first[i + 1]!; k++) if (to[k]! < i) sum += area[k]! * z[to[k]!]!;
      z[i] = sum / d[i]!;
    }
    for (let i = n - 1; i >= 0; i--) {
      let sum = 0;
      for (let k = first[i]!; k < first[i + 1]!; k++) if (to[k]! > i) sum += area[k]! * z[to[k]!]!;
      z[i]! += sum / d[i]!;
    }
  };
  let rz = 0;
  for (let round = 0; round < ROUNDS; round++) {
    let worst = 0;
    for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(r[i]!) / diagonal[i]!);
    if (worst < RIGHT_TO) break;
    help();
    let now = 0;
    for (let i = 0; i < n; i++) now += r[i]! * z[i]!;
    const on = round ? now / rz : 0;
    rz = now;
    let pq = 0;
    for (let i = 0; i < n; i++) p[i] = z[i]! + on * p[i]!;
    for (let i = 0; i < n; i++) {
      let sum = diagonal[i]! * p[i]!;
      for (let k = first[i]!; k < first[i + 1]!; k++) sum -= area[k]! * p[to[k]!]!;
      q[i] = sum;
      pq += sum * p[i]!;
    }
    const by = rz / pq;
    for (let i = 0; i < n; i++) {
      x[i]! += by * p[i]!;
      r[i]! -= by * q[i]!;
    }
  }
  return x;
}

/** Gives the flow out of each length through each of its doorways (m³/s); below zero it comes in. */
export function createDraught(): (lengths: Lengths) => Float64Array {
  let last: { draw: Draw; pull: Float64Array } | null = null;
  const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);
  return (lengths) => {
    const { mouthY, first, to, area } = lengths, flow = new Float64Array(to.length), draw = drawOf(lengths);
    if (!draw) return flow;
    // The same ways between the same openings draw as they did.
    const pull = last && (['diagonal', 'from', 'first', 'to', 'area'] as const).every((key) => same(last!.draw[key], draw[key])) ? last.pull : pullIn(draw);
    last = { draw, pull };
    const { through, at } = draw, pullAt = (i: number) => (at[i]! < 0 ? mouthY[i]! : pull[at[i]!]!);
    const give = (i: number, k: number) => void (flow[k] = (pullAt(to[k]!) - pullAt(i)) * (area[k]! / SIZE) * DRAWS);
    for (const i of through) for (let k = first[i]!; k < first[i + 1]!; k++) {
      give(i, k);
      // The other side of a doorway to the open air.
      if (at[to[k]!]! < 0) for (let back = first[to[k]!]!; back < first[to[k]! + 1]!; back++) if (to[back] === i) give(to[k]!, back);
    }
    return flow;
  };
}
