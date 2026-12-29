/**
 * Which open space is joined to which (docs/03 §5): an old working behind the rock is no part of the drift beside it until
 * somebody breaks into it. Told by the cells of the open-space grid, and worked out again only where the rock has changed.
 */
import { ROCK, type Vec3 } from '../contracts/rock';
import { chunkAt, chunkKey, type RockMass } from './mass';

const N = ROCK.openCells, CELL = ROCK.openCellM;

/** The parts of one chunk's open space: for each cell the number of its part, from 1. 0: rock. */
interface Parts { grid: Uint8Array; of: Uint16Array; count: number }
/** Which parts meet across the ends of two chunks. */
interface Seam { here: Parts; there: Parts; pairs: readonly (readonly [number, number])[] }

export interface Space {
  /** Says for any place whether its open space is joined to one of these. Null: none of these is open space. */
  joined(from: readonly Vec3[]): ((p: Vec3) => boolean) | null;
}

function partsOf(grid: Uint8Array): Parts {
  const of = new Uint16Array(N ** 3), names: number[] = [0];
  const root = (a: number): number => {
    while (names[a] !== a) a = names[a] = names[names[a]!]!;
    return a;
  };
  const near = [1, N, N * N];
  for (let i = 0; i < of.length; i++) {
    if (!(i & 7) && !grid[i >> 3]) {
      i += 7;
      continue;
    }
    if (!(grid[i >> 3]! >> (i & 7) & 1)) continue;
    const at = [i % N, Math.floor(i / N) % N, Math.floor(i / (N * N))];
    let mine = 0;
    for (let axis = 0; axis < 3; axis++) {
      const other = at[axis]! > 0 ? of[i - near[axis]!]! : 0;
      if (!other) continue;
      const theirs = root(other);
      if (mine) names[Math.max(mine, theirs)] = mine = Math.min(mine, theirs);
      else mine = theirs;
    }
    of[i] = mine || (names.push(names.length) - 1);
  }
  for (let i = 0; i < of.length; i++) if (of[i]) of[i] = root(of[i]!);
  return { grid, of, count: names.length };
}

export function createSpace(mass: RockMass): Space {
  const parts = new Map<number, Parts>(), seams = new Map<number, Seam>();
  /** For each chunk, the name its parts have in the whole hill. */
  let names = new Map<number, Int32Array>();
  let madeFor = -1;

  const partsAt = (key: number): Parts | null => {
    const grid = mass.grid(key), was = parts.get(key);
    if (!grid) return null;
    if (was?.grid === grid) return was;
    const now = partsOf(grid);
    parts.set(key, now);
    return now;
  };
  /** Along x, then z, then y, as the cells lie in a chunk. */
  const seamOf = (key: number, axis: number, here: Parts, there: Parts): Seam => {
    const was = seams.get(key * 3 + axis);
    if (was && was.here === here && was.there === there) return was;
    const step = N ** axis, met = new Map<number, [number, number]>();
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      const cell = axis === 0 ? N * (a + N * b) : axis === 1 ? a + N * N * b : a + N * b;
      const mine = here.of[cell + step * (N - 1)]!, theirs = there.of[cell]!;
      if (mine && theirs) met.set(mine * 65536 + theirs, [mine, theirs]);
    }
    const seam = { here, there, pairs: [...met.values()] };
    seams.set(key * 3 + axis, seam);
    return seam;
  };
  const rebuild = () => {
    if (madeFor === mass.version()) return;
    madeFor = mass.version();
    names = new Map();
    const parent: number[] = [];
    const root = (a: number): number => {
      while (parent[a] !== a) a = parent[a] = parent[parent[a]!]!;
      return a;
    };
    const all = mass.openChunks().flatMap((key) => {
      const one = partsAt(key);
      if (one) names.set(key, Int32Array.from({ length: one.count }, () => parent.push(parent.length) - 1));
      return one ? [{ key, one }] : [];
    });
    for (const { key, one } of all) {
      const [x, y, z] = chunkAt(key);
      [chunkKey(x + 1, y, z), chunkKey(x, y, z + 1), chunkKey(x, y + 1, z)].forEach((other, axis) => {
        const there = names.has(other) ? partsAt(other) : null;
        if (there) for (const [mine, theirs] of seamOf(key, axis, one, there).pairs) parent[root(names.get(key)![mine]!)] = root(names.get(other)![theirs]!);
      });
    }
    for (const name of names.values()) for (let i = 0; i < name.length; i++) name[i] = root(name[i]!);
  };
  const nameAt = (p: Vec3): number => {
    const [x, y, z] = p.map((v) => Math.floor(v / CELL + 1e-6)) as unknown as Vec3;
    const at = [x, y, z].map((v) => Math.floor(v / N)) as unknown as Vec3, key = chunkKey(...at), its = names.get(key);
    const part = its ? partsAt(key)!.of[x - at[0] * N + N * (z - at[2] * N + N * (y - at[1] * N))]! : 0;
    return part ? its![part]! : -1;
  };
  return {
    joined(from) {
      rebuild();
      const ours = new Set(from.map(nameAt).filter((name) => name >= 0));
      return ours.size ? (p) => ours.has(nameAt(p)) : null;
    },
  };
}
