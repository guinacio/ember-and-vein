/** Walking on ground the rock core reports: its open-space grid as a `WalkSpace`. M's from here on (docs/19). */
import { BODY, type WalkSpace } from '../contracts/place';
import { ROCK, type RockChunk } from '../contracts/rock';
import { PLAYER } from '../game/movement';

/** One number for a chunk's three indices, each from -512 to 511. */
export const chunkId = (x: number, y: number, z: number): number => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

/** Whether the rock has told of the ground at a point yet: it does so only for some way round the player. */
export const isKnown = (chunks: ReadonlyMap<number, unknown>, { x, y, z }: Readonly<{ x: number; y: number; z: number }>): boolean =>
  chunks.has(chunkId(Math.floor(x / ROCK.chunkM), Math.floor(y / ROCK.chunkM), Math.floor(z / ROCK.chunkM)));

const N = ROCK.openCells;
const CELL = ROCK.openCellM;
/** How far below the feet a floor is looked for. */
const DROP_M = 3;
/** Rounding on heights that are whole cells. */
const EPS = 1e-6;

export function rockWalk(chunks: () => ReadonlyMap<number, Pick<RockChunk, 'open'>>): WalkSpace {
  const open = (x: number, y: number, z: number): boolean => {
    const cx = Math.floor(x / N), cy = Math.floor(y / N), cz = Math.floor(z / N);
    const chunk = chunks().get(chunkId(cx, cy, cz));
    // Ground nobody has heard of yet is solid: the player waits for it rather than falls through it.
    if (!chunk) return false;
    const bit = x - cx * N + N * (z - cz * N + N * (y - cy * N));
    return (chunk.open[bit >> 3]! >> (bit & 7) & 1) === 1;
  };
  const cell = (v: number) => Math.floor(v / CELL + EPS);

  return {
    floorAt(x, z, fromY) {
      const cx = cell(x), cz = cell(z);
      const lowest = cell(fromY - DROP_M);
      let wasOpen = false;
      for (let y = cell(fromY + BODY.stepM); y >= lowest; y--) {
        const isOpen = open(cx, y, cz);
        if (wasOpen && !isOpen) return (y + 1) * CELL;
        wasOpen = isOpen;
      }
      return null;
    },
    blocked(x, z, y, heightM) {
      const r = PLAYER.radius;
      const x0 = cell(x - r), x1 = cell(x + r), z0 = cell(z - r), z1 = cell(z + r);
      // What is no higher than a step is climbed, not walked into.
      const y0 = cell(y + BODY.stepM), y1 = cell(y + heightM - 2 * EPS);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const dx = Math.max(cx * CELL - x, 0, x - (cx + 1) * CELL), dz = Math.max(cz * CELL - z, 0, z - (cz + 1) * CELL);
        if (dx * dx + dz * dz >= r * r) continue;
        for (let cy = y0; cy <= y1; cy++) if (!open(cx, cy, cz)) return true;
      }
      return false;
    },
  };
}
