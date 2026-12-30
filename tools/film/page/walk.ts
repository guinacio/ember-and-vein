/** A way for the feet from one place to another, round what stands there. */
import type { WalkSpace } from '../../../src/contracts/place';
export interface Spot { x: number; y: number; z: number }
/** Between two places that are tried (m). */
const CELL = 0.12;
export function pathTo(walk: WalkSpace, from: Spot, to: Spot): Spot[] {
  const free = (x: number, z: number, fromY: number): number | null => {
    const y = walk.floorAt(x, z, fromY);
    if (y === null || Math.abs(y - fromY) > 0.35) return null;
    return walk.blocked(x, z, y, 1.7) ? null : y;
  };
  const clear = (a: Spot, b: Spot): boolean => {
    const m = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(m / 0.06);
    let y = a.y;
    for (let i = 1; i < n; i++) {
      const at = free(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, y);
      if (at === null) return false;
      y = at;
    }
    return true;
  };
  if (clear(from, to)) return [from, to];
  const key = (i: number, k: number) => `${i},${k}`, open = new Map<string, { i: number; k: number; g: number; f: number; y: number; by: string | null }>(), shut = new Map<string, { i: number; k: number; y: number; by: string | null }>();
  const far = (i: number, k: number) => Math.hypot(from.x + i * CELL - to.x, from.z + k * CELL - to.z);
  open.set(key(0, 0), { i: 0, k: 0, g: 0, f: far(0, 0), y: from.y, by: null });
  let end: string | null = null;
  for (let n = 0; n < 30000 && open.size; n++) {
    let best: string | null = null, least = Infinity;
    for (const [id, one] of open) if (one.f < least) [best, least] = [id, one.f];
    const one = open.get(best!)!;
    open.delete(best!);
    shut.set(best!, one);
    if (far(one.i, one.k) < CELL) { end = best; break; }
    for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
      if (!di && !dk) continue;
      const i = one.i + di, k = one.k + dk, id = key(i, k);
      if (shut.has(id)) continue;
      const y = free(from.x + i * CELL, from.z + k * CELL, one.y);
      if (y === null) continue;
      const g = one.g + CELL * Math.hypot(di, dk), was = open.get(id);
      if (!was || g < was.g) open.set(id, { i, k, g, f: g + far(i, k), y, by: best });
    }
  }
  if (!end) { console.warn('no way found'); return [from, to]; }
  const back: Spot[] = [to];
  for (let id: string | null = end; id; id = shut.get(id)!.by) { const { i, k, y } = shut.get(id)!; back.push({ x: from.x + i * CELL, y, z: from.z + k * CELL }); }
  const all = back.reverse(), pulled = [all[0]!];
  for (let i = 0; i < all.length - 1;) {
    let j = all.length - 1;
    while (j > i + 1 && !clear(all[i]!, all[j]!)) j--;
    pulled.push(all[j]!);
    i = j;
  }
  // Nobody turns on a point.
  let round = pulled;
  for (let n = 0; n < 2; n++) round = round.flatMap((p, i) => (i === 0 || i === round.length - 1 ? [p] : [round[i - 1]!, round[i + 1]!].map((q) => ({ x: p.x + (q.x - p.x) * 0.2, y: p.y + (q.y - p.y) * 0.2, z: p.z + (q.z - p.z) * 0.2 }))));
  return round;
}
