/**
 * The open space in lengths of half a metre, joined where they meet (docs/03 §6). Counted again only where the rock has
 * changed. Two spaces with less rock than a length between them may count as one.
 */
import { ROCK, type Vec3 } from '../contracts/rock';
import { inBox } from './hill';
import { chunkAt, chunkKey, type RockMass } from './mass';

/** Size of a length (m). */
export const SIZE = 0.5;
const CELL = ROCK.openCellM, N = ROCK.openCells;
/** Lengths along a chunk, and cells of the open-space grid along a length. */
const L = ROCK.chunkM / SIZE, CELLS = N / L;
/** Less room, or a smaller hole between two lengths, does not count (m³, m²). */
const LEAST_M3 = 0.004, LEAST_M2 = 0.005;

/** All lengths, in an order that depends on nothing but where they are. */
export interface Lengths {
  keys: readonly number[];
  index: ReadonlyMap<number, number>;
  volume: Float64Array;
  /** In the open air: its height for the draught (m), or NaN inside the hill. */
  mouthY: Float64Array;
  /** The way to the nearest opening (m); Infinity: shut in. */
  farM: Float64Array;
  /** Doorways of length i: those from `first[i]` up to `first[i + 1]`, where each leads and how wide it is (m²). */
  first: Int32Array;
  to: Int32Array;
  area: Float64Array;
}
/** Lengths are numbered as chunks are. */
export const lengthKeyAt = (p: Vec3) => chunkKey(Math.floor(p[0] / SIZE + 1e-6), Math.floor(p[1] / SIZE + 1e-6), Math.floor(p[2] / SIZE + 1e-6));

/** What one chunk's grid gives: open room in each length, and the doorway to the next one along x, y and z. */
interface Counted { grids: readonly (Uint8Array | null)[]; volume: Float64Array; doors: Float64Array }

export function createLengths(mass: RockMass): () => Lengths {
  const counted = new Map<number, Counted>();
  const mouths = new Map<number, Float64Array>();
  let madeFor = -1, made: Lengths;

  const lengthOf = (x: number, y: number, z: number) => Math.floor(x / CELLS) + L * (Math.floor(z / CELLS) + L * Math.floor(y / CELLS));
  const count = (key: number, at: Vec3): Counted | null => {
    const grids = [mass.grid(key), mass.grid(chunkKey(at[0] + 1, at[1], at[2])), mass.grid(chunkKey(at[0], at[1] + 1, at[2])), mass.grid(chunkKey(at[0], at[1], at[2] + 1))] as const;
    const grid = grids[0], was = counted.get(key);
    if (!grid) return null;
    if (was && was.grids.every((one, i) => one === grids[i])) return was;
    const volume = new Float64Array(L ** 3), doors = new Float64Array(3 * L ** 3);
    const open = (of: Uint8Array | null, x: number, y: number, z: number) => {
      const bit = x + N * (z + N * y);
      return of !== null && (of[bit >> 3]! >> (bit & 7) & 1) === 1;
    };
    for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const bit = x + N * (z + N * y);
      if (!(bit & 7) && !grid[bit >> 3]) {
        x += 7;
        continue;
      }
      if (!(grid[bit >> 3]! >> (bit & 7) & 1)) continue;
      const i = lengthOf(x, y, z);
      volume[i]! += CELL ** 3;
      if (x % CELLS === CELLS - 1 && (x + 1 < N ? open(grid, x + 1, y, z) : open(grids[1], 0, y, z))) doors[3 * i]! += CELL ** 2;
      if (y % CELLS === CELLS - 1 && (y + 1 < N ? open(grid, x, y + 1, z) : open(grids[2], x, 0, z))) doors[3 * i + 1]! += CELL ** 2;
      if (z % CELLS === CELLS - 1 && (z + 1 < N ? open(grid, x, y, z + 1) : open(grids[3], x, y, 0))) doors[3 * i + 2]! += CELL ** 2;
    }
    const out = { grids, volume, doors };
    counted.set(key, out);
    return out;
  };
  /** The height of the mouth each length of a chunk lies in, or NaN. */
  const mouthsOf = (key: number, at: Vec3): Float64Array => {
    let out = mouths.get(key);
    if (out) return out;
    out = new Float64Array(L ** 3).fill(NaN);
    for (let i = 0; i < out.length; i++) {
      const mouth = mass.hill.mouths.find((box) => inBox(box, (at[0] * L + i % L + 0.5) * SIZE, (at[1] * L + Math.floor(i / L ** 2) + 0.5) * SIZE, (at[2] * L + Math.floor(i / L) % L + 0.5) * SIZE));
      if (mouth) out[i] = (mouth.min[1] + mouth.max[1]) / 2;
    }
    mouths.set(key, out);
    return out;
  };

  const make = (): Lengths => {
    const chunks = new Map<number, Counted & { at: Vec3; index: Int32Array }>();
    const keys: number[] = [], index = new Map<number, number>(), volumes: number[] = [], heights: number[] = [];
    for (const key of mass.openChunks()) {
      const at = chunkAt(key), one = count(key, at);
      if (!one) continue;
      const mouthY = mouthsOf(key, at), here = new Int32Array(L ** 3).fill(-1);
      for (let i = 0; i < here.length; i++) {
        if (one.volume[i]! < LEAST_M3) continue;
        const id = chunkKey(at[0] * L + i % L, at[1] * L + Math.floor(i / L ** 2), at[2] * L + Math.floor(i / L) % L);
        here[i] = keys.push(id) - 1;
        index.set(id, here[i]!);
        volumes.push(one.volume[i]!);
        heights.push(mouthY[i]!);
      }
      chunks.set(key, { ...one, at, index: here });
    }
    const n = keys.length, first = new Int32Array(n + 1), to: number[] = [], area: number[] = [];
    const join = (other: number | undefined, wide: number) => {
      if (other === undefined || other < 0 || wide < LEAST_M2) return;
      to.push(other);
      area.push(wide);
    };
    for (const { at, index: here, doors } of chunks.values()) {
      // The chunk before and after along each axis, and the step from one length to the next.
      const beside = [0, 1, 2].map((axis) => [-1, 1].map((by) => chunks.get(chunkKey(at[0] + (axis === 0 ? by : 0), at[1] + (axis === 1 ? by : 0), at[2] + (axis === 2 ? by : 0)))));
      for (let i = 0; i < here.length; i++) {
        if (here[i]! < 0) continue;
        for (let axis = 0; axis < 3; axis++) {
          const step = [1, L * L, L][axis]!, along = Math.floor(i / step) % L;
          const back = along > 0 ? { doors, index: here } : beside[axis]![0], b = along > 0 ? i - step : i + step * (L - 1);
          if (back) join(back.index[b], back.doors[3 * b + axis]!);
          const on = along < L - 1 ? here : beside[axis]![1]?.index, f = along < L - 1 ? i + step : i - step * (L - 1);
          join(on?.[f], doors[3 * i + axis]!);
        }
        first[here[i]! + 1] = to.length;
      }
    }
    const farM = new Float64Array(n).fill(Infinity), queue: number[] = [];
    heights.forEach((y, i) => {
      if (Number.isNaN(y)) return;
      farM[i] = 0;
      queue.push(i);
    });
    for (const i of queue) for (let k = first[i]!; k < first[i + 1]!; k++) if (farM[to[k]!] === Infinity) {
      farM[to[k]!] = farM[i]! + SIZE;
      queue.push(to[k]!);
    }
    return { keys, index, volume: Float64Array.from(volumes), mouthY: Float64Array.from(heights), farM, first, to: Int32Array.from(to), area: Float64Array.from(area) };
  };

  return () => {
    if (madeFor !== mass.version()) made = make();
    madeFor = mass.version();
    return made;
  };
}
