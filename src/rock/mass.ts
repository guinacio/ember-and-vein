/**
 * The standing rock: which blocks there are, what they touch, and where the open space is (docs/03 §2.2). Only a cell
 * that something happened to is kept; every other one is worked out from its numbers.
 */
import { ROCK, type Vec3 } from '../contracts/rock';
import { STUFF } from '../contracts/stuff';
import { createCells, type Cell, type Cells } from './cells';
import { inBox, type Box, type Hill } from './hill';
import { areaOf, clipLoop, cut, middleOf, type Face, type Plane, type Solid } from './solid';
import { add, dot, unit } from './vec';

/** A block, standing or loose. A loose one keeps the frame it stood in; its body says where that is now. */
export interface Block {
  id: number;
  cell: Cell;
  /** The part of the cell it came from, and what was cut off it since. */
  piece: number;
  cuts: readonly Plane[];
  /** Those of the piece, then the cuts. Faces of the solid count into it. */
  planes: readonly Plane[];
  solid: Solid;
  /** For each plane: how far the crack along it has opened, 0 sound to 1 through. */
  open: number[];
  heat01: number;
  /** Rock already beaten off it that has not fallen yet (m³). */
  owedM3: number;
}
export interface Contact {
  face: Face;
  /** Null: the ground at the end of the hill, which never moves. */
  other: Block | null;
  /** The other's plane against this one, if it has one there. */
  plane: number;
  area: number;
  at: Vec3;
  /** Pascals, while the crack is closed. */
  bond: number;
}
/** What a face of a block touches, and how much of it is bare. */
export interface Touch {
  contacts: readonly Contact[];
  /** By index in `solid.faces` (m²). */
  bare: readonly number[];
  /** How much of it is seen: what is bare, and of an old wall also what the joint beside it leans over. That one holds there, but hides nothing. */
  seen: readonly number[];
}

/** A block in a save: the cell, the piece, the cuts and what else changed. */
export type SavedBlock = [id: number, cell: number, piece: number, cuts: Plane[], open: number[], heat01: number, owedM3: number];

const N = ROCK.openCells, CELL = ROCK.openCellM;
/** Gaps up to this still count as touching (m). */
const TOUCH_M = 0.003;
export const chunkKey = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
export const chunkAt = (key: number): Vec3 => [Math.floor(key / 1048576) - 512, Math.floor(key / 1024) % 1024 - 512, key % 1024 - 512];

export function kgOf(volume: number, { layer, ore01 }: Cell): Record<string, number> {
  const kg: Record<string, number> = {};
  if (layer.ore) kg[layer.ore.stuff] = volume * ore01 * STUFF[layer.ore.stuff]!.density;
  kg[layer.waste] = volume * (1 - ore01) * STUFF[layer.waste]!.density;
  return kg;
}
export const sumKg = (kg: Readonly<Record<string, number>>) => Object.values(kg).reduce((a, b) => a + b, 0);
export const massOf = (block: Block) => sumKg(kgOf(block.solid.volume, block.cell));

/** A block from its cell and its cuts. Always the same numbers for the same cuts, so a save needs no corners. */
export function blockOf(id: number, cell: Cell, piece: number, cuts: readonly Plane[], open: readonly number[] | null, heat01 = 0, owedM3 = 0): Block | null {
  const from = cell.pieces[piece];
  if (!from) return null;
  let solid: Solid | null = from.solid;
  for (let i = 0; i < cuts.length && solid; i++) solid = cut(solid, cuts[i]!, from.planes.length + i);
  if (!solid) return null;
  const planes = [...from.planes, ...cuts];
  return { id, cell, piece, cuts, planes, solid, open: open ? [...open] : planes.map((p) => p.open01 ?? 0), heat01, owedM3 };
}
/** The block with one more cut, or null if nothing is left. Cuts that no longer show are forgotten. */
export function cutBlock(block: Block, plane: Plane, id = block.id): Block | null {
  const base = block.planes.length - block.cuts.length;
  const solid = cut(block.solid, plane, block.planes.length);
  if (!solid) return null;
  const shows = new Set(solid.faces.map((face) => face.plane));
  const kept = block.cuts.map((_, i) => i).filter((i) => shows.has(base + i));
  return blockOf(id, block.cell, block.piece, [...kept.map((i) => block.cuts[i]!), plane],
    [...block.open.slice(0, base), ...kept.map((i) => block.open[base + i]!), plane.open01 ?? 0], block.heat01, block.owedM3);
}
export const saveBlock = (b: Block): SavedBlock => [b.id, b.cell.key, b.piece, [...b.cuts], [...b.open], b.heat01, b.owedM3];

/** A crack is drawn a third, two thirds or all open, so that not every scratch draws a chunk anew. */
export const gapeOf = (open01: number): number => Math.floor(open01 * 3 + 0.05) / 3;

/** Marks a solid's cells in a chunk's grid. */
export function mark(open: Uint8Array, [cx, cy, cz]: Vec3, solid: Solid, isOpen: boolean): void {
  const from = [cx * N, cy * N, cz * N] as const;
  const lo = [0, 1, 2].map((i) => Math.max(0, Math.ceil(solid.min[i]! / CELL - 0.5) - from[i]!)) as unknown as Vec3;
  const hi = [0, 1, 2].map((i) => Math.min(N - 1, Math.floor(solid.max[i]! / CELL - 0.5) - from[i]!)) as unknown as Vec3;
  if (lo[0] > hi[0] || lo[1] > hi[1] || lo[2] > hi[2]) return;
  const sides = solid.faces.map(({ n, loop }) => [n[0], n[1], n[2], dot(n, loop[0]!) + 1e-9] as const);
  for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (let x = lo[0]; x <= hi[0]; x++) {
    const px = (from[0] + x + 0.5) * CELL, py = (from[1] + y + 0.5) * CELL, pz = (from[2] + z + 0.5) * CELL;
    if (!sides.every((s) => s[0] * px + s[1] * py + s[2] * pz <= s[3])) continue;
    const bit = x + N * (z + N * y);
    if (isOpen) open[bit >> 3]! |= 1 << (bit & 7);
    else open[bit >> 3]! &= ~(1 << (bit & 7));
  }
}

export interface RockMass {
  hill: Hill;
  cells: Cells;
  blocks(cell: Cell): readonly Block[];
  /** Standing blocks whose bounds meet a box. */
  near(min: Vec3, max: Vec3): Block[];
  /** The standing block at a point, or the one just past it along `dir`. */
  blockAt(p: Vec3, dir?: Vec3): Block | null;
  touch(block: Block): Touch;
  /** What still holds a contact, 0..1 of its bond gone. */
  opened(block: Block, contact: Contact): number;
  /** Opens the crack along one plane of a block. */
  open(block: Block, plane: number, to01: number): void;
  /** Something else about a block changed: keep it. */
  keep(block: Block): void;
  /** Puts other blocks, or none, in a block's place. */
  replace(block: Block, by: readonly Block[]): void;
  isOpen(p: Vec3): boolean;
  /** Bits of the chunk, open where there is no standing rock. Belongs to the mass: copy it. Null: nothing open. */
  grid(key: number): Uint8Array | null;
  /** Chunks that may hold open space, in order: those of the old openings, and wherever something was dug. */
  openChunks(): readonly number[];
  /** Cells of a chunk that have a face on open space, or once had. */
  shown(key: number): Iterable<Cell>;
  /** Cells that differ from the untouched hill. */
  touched(): ReadonlyMap<number, readonly Block[]>;
  /** Chunks changed since the last call. */
  dirty(): Set<number>;
  newId(): number;
  nextId(): number;
  /** Counts the changes, for whoever keeps something worked out from the open space. */
  version(): number;
}

export function createMass(hill: Hill, saved?: { blocks: [number, SavedBlock[]][]; nextId: number }): RockMass {
  const cells: Cells = createCells(hill);
  const standing = new Map<number, readonly Block[]>();
  const changed = new Map<number, readonly Block[]>();
  const touches = new Map<number, Touch>();
  const grids = new Map<number, Uint8Array | null>();
  const shown = new Map<number, Set<Cell>>();
  let dirty = new Set<number>();
  /** Chunks with open space, and the same in order until there is another. */
  const airy = new Set<number>();
  let inOrder: readonly number[] | null = null;
  let nextId = saved?.nextId ?? 1;
  let version = 0;

  const chunksOf = (min: Vec3, max: Vec3, more = 0.02): number[] => {
    const out: number[] = [];
    const at = (v: number) => Math.floor(v / ROCK.chunkM);
    for (let x = at(min[0] - more); x <= at(max[0] + more); x++) for (let y = at(min[1] - more); y <= at(max[1] + more); y++) for (let z = at(min[2] - more); z <= at(max[2] + more); z++) out.push(chunkKey(x, y, z));
    return out;
  };
  const show = (min: Vec3, max: Vec3) => {
    for (const cell of cells.near(add(min, [1, 1, 1], -0.02), add(max, [1, 1, 1], 0.02))) for (const { solid } of cell.pieces) for (const key of chunksOf(solid.min, solid.max)) shownIn(key).add(cell);
  };
  const shownIn = (key: number) => {
    let set = shown.get(key);
    if (!set) {
      shown.set(key, (set = new Set()));
      // What the old openings laid bare.
      const at = chunkAt(key), min = at.map((c) => c * ROCK.chunkM) as unknown as Vec3, max = at.map((c) => (c + 1) * ROCK.chunkM) as unknown as Vec3;
      for (const one of [...hill.openings, ...hill.airIn]) {
        const from = min.map((v, i) => Math.max(v, one.min[i]! - 0.02)) as unknown as Vec3, to = max.map((v, i) => Math.min(v, one.max[i]! + 0.02)) as unknown as Vec3;
        if (from.every((v, i) => v <= to[i]!)) for (const cell of cells.near(from, to)) set.add(cell);
      }
    }
    return set;
  };

  /** The grid of a chunk before anybody dug there. Null: solid. */
  const natural = new Map<number, Uint8Array | null>();
  const untouched = (key: number): Uint8Array | null => {
    const was = natural.get(key);
    if (was !== undefined) return was;
    const [x0, y0, z0] = chunkAt(key).map((c) => c * ROCK.chunkM) as unknown as Vec3;
    const near = (box: Box) => inBox(box, x0 + ROCK.chunkM / 2, y0 + ROCK.chunkM / 2, z0 + ROCK.chunkM / 2, ROCK.chunkM / 2);
    const openings = hill.openings.filter(near), air = hill.airIn.some(near);
    const grid = openings.length || air ? new Uint8Array(N ** 3 / 8) : null;
    const px = (i: number) => x0 + (i + 0.5) * CELL, py = (i: number) => y0 + (i + 0.5) * CELL, pz = (i: number) => z0 + (i + 0.5) * CELL;
    const fill = (box: Box, isOpen?: (x: number, y: number, z: number) => boolean) => {
      for (let y = 0; y < N; y++) if (py(y) >= box.min[1] && py(y) < box.max[1]) for (let z = 0; z < N; z++) if (pz(z) >= box.min[2] && pz(z) < box.max[2]) for (let x = 0; x < N; x++) {
        if (px(x) < box.min[0] || px(x) >= box.max[0] || (isOpen && !isOpen(px(x), py(y), pz(z)))) continue;
        const bit = x + N * (z + N * y);
        grid![bit >> 3]! |= 1 << (bit & 7);
      }
    };
    for (const box of openings) fill(box);
    if (air) for (const box of hill.airIn.filter(near)) fill(box, hill.air);
    natural.set(key, grid);
    return grid;
  };

  /** What opened in a cell or was left of it, and not only cracked. */
  const dug = (cell: Cell) => {
    const blocks = changed.get(cell.key);
    return blocks !== undefined && (blocks.length !== cell.pieces.length || blocks.some((one) => one.cuts.length > 0));
  };
  const airIn = (min: Vec3, max: Vec3) => {
    for (const key of chunksOf(min, max, 0)) if (!airy.has(key)) {
      airy.add(key);
      inOrder = null;
    }
  };
  for (const { min, max } of [...hill.openings, ...hill.airIn]) airIn(min, max);

  /** A chunk's grid with these cells as they are now. What a cell left open is open unless a dug block stands there. */
  const drawn = (key: number, was: Uint8Array | null, these: Iterable<Cell>, round: Iterable<Cell>): Uint8Array | null => {
    const at = chunkAt(key);
    const here = [...these].filter((cell) => dug(cell) && cell.pieces.some(({ solid }) => [0, 1, 2].every((i) => solid.min[i]! < (at[i]! + 1) * ROCK.chunkM && solid.max[i]! > at[i]! * ROCK.chunkM)));
    if (!here.length) return was;
    const grid = was?.slice() ?? new Uint8Array(N ** 3 / 8);
    for (const { pieces } of here) for (const { solid } of pieces) mark(grid, at, solid, true);
    for (const cell of round) if (dug(cell)) for (const { solid } of mass.blocks(cell)) mark(grid, at, solid, false);
    return grid;
  };

  const mass: RockMass = {
    hill, cells,
    blocks(cell) {
      let blocks = standing.get(cell.key);
      if (!blocks) standing.set(cell.key, (blocks = cell.pieces.map((_, i) => blockOf(-(cell.key * 16 + i + 1), cell, i, [], null)!)));
      return blocks;
    },
    near(min, max) {
      const out: Block[] = [];
      for (const cell of cells.near(min, max)) for (const block of mass.blocks(cell)) {
        const { solid } = block;
        if (solid.min[0] <= max[0] && solid.max[0] >= min[0] && solid.min[1] <= max[1] && solid.max[1] >= min[1] && solid.min[2] <= max[2] && solid.max[2] >= min[2]) out.push(block);
      }
      return out;
    },
    blockAt(p, dir) {
      // A point on a face may lie a hair outside, and the drawn face lies a little behind the true one.
      for (const s of dir ? [0.02, 0.05, 0.09] : [0]) {
        const at = dir ? add(p, unit(dir), s) : p;
        const found = mass.near(at, at).find(({ solid }) => solid.faces.every(({ n, loop }) => dot(n, at) <= dot(n, loop[0]!) + 1e-6));
        if (found) return found;
      }
      return null;
    },
    touch(block) {
      let touch = touches.get(block.id);
      if (touch) return touch;
      const { solid } = block;
      const around = mass.near(add(solid.min, [1, 1, 1], -TOUCH_M), add(solid.max, [1, 1, 1], TOUCH_M)).filter((one) => one !== block);
      const contacts: Contact[] = [], seen: number[] = [];
      const bare = solid.faces.map((face, i) => {
        const area = areaOf(face.loop, face.n), plane = block.planes[face.plane]!;
        if (plane.outside) {
          contacts.push({ face, other: null, plane: -1, area, at: middleOf(face.loop), bond: Infinity });
          return (seen[i] = 0);
        }
        const d = dot(face.n, face.loop[0]!);
        let left = area, leaning = 0;
        for (const other of around) {
          // It must have a face against this one: a neighbour beside it does not touch it here.
          let against = -1, best = -0.9;
          for (const side of other.solid.faces) {
            const facing = dot(side.n, face.n);
            if (facing < best && Math.abs(dot(side.n, side.loop[0]!) + d) < 0.03) [best, against] = [facing, side.plane];
          }
          if (against < 0) continue;
          let loop: readonly Vec3[] = face.loop;
          for (const side of other.solid.faces) if (side.plane !== against) {
            loop = clipLoop(loop, side.n, dot(side.n, side.loop[0]!));
            if (!loop.length) break;
          }
          if (!loop.length) continue;
          const shared = areaOf(loop, face.n);
          if (shared < 1e-5) continue;
          left -= shared;
          if (plane.kind === 'cut' && best > -0.999) leaning += shared;
          contacts.push({ face, other, plane: against, area: shared, at: middleOf(loop), bond: Math.min(plane.bond, other.planes[against]!.bond) });
        }
        seen[i] = Math.max(0, left + leaning);
        return Math.max(0, left);
      });
      touches.set(block.id, (touch = { contacts, bare, seen }));
      return touch;
    },
    opened: (block, { face, other, plane }) => (other ? Math.max(block.open[face.plane]!, plane < 0 ? 0 : other.open[plane]!) : 0),
    open(block, plane, to01) {
      const was = block.open[plane]!;
      if (was >= to01) return;
      block.open[plane] = Math.min(1, to01);
      mass.keep(block);
      // A crack is seen to open.
      if (gapeOf(block.open[plane]!) !== gapeOf(was)) for (const key of chunksOf(block.solid.min, block.solid.max)) dirty.add(key);
    },
    keep: (block) => void changed.set(block.cell.key, mass.blocks(block.cell)),
    replace(block, by) {
      const { cell, solid } = block;
      const blocks = mass.blocks(cell).filter((one) => one !== block).concat(by);
      standing.set(cell.key, blocks);
      changed.set(cell.key, blocks);
      version++;
      const min = add(solid.min, [1, 1, 1], -0.02), max = add(solid.max, [1, 1, 1], 0.02);
      for (const one of mass.near(min, max)) touches.delete(one.id);
      touches.delete(block.id);
      if (dug(cell)) for (const piece of cell.pieces) airIn(piece.solid.min, piece.solid.max);
      const round = dug(cell) ? cell.pieces.flatMap((piece) => cells.near(piece.solid.min, piece.solid.max)) : [];
      for (const key of chunksOf(min, max, 0)) {
        const was = grids.get(key);
        if (was !== undefined) grids.set(key, drawn(key, was, [cell], round));
        dirty.add(key);
      }
      show(min, max);
      // A face that spans two chunks is drawn in both.
      for (const one of mass.near(min, max)) for (const key of chunksOf(one.solid.min, one.solid.max)) dirty.add(key);
    },
    isOpen(p) {
      const x = Math.floor(p[0] / CELL + 1e-6), y = Math.floor(p[1] / CELL + 1e-6), z = Math.floor(p[2] / CELL + 1e-6);
      const cx = Math.floor(x / N), cy = Math.floor(y / N), cz = Math.floor(z / N);
      const grid = mass.grid(chunkKey(cx, cy, cz));
      if (!grid) return false;
      const bit = x - cx * N + N * (z - cz * N + N * (y - cy * N));
      return (grid[bit >> 3]! >> (bit & 7) & 1) === 1;
    },
    grid(key) {
      let grid = grids.get(key);
      if (grid !== undefined) return grid;
      const all = [...changed.keys()].map((cell) => cells.at(cell)!);
      grids.set(key, (grid = drawn(key, untouched(key), all, all)));
      return grid;
    },
    openChunks: () => (inOrder ??= [...airy].sort((a, b) => a - b)),
    shown: shownIn,
    touched: () => changed,
    dirty() {
      const out = dirty;
      dirty = new Set();
      return out;
    },
    newId: () => nextId++,
    nextId: () => nextId,
    version: () => version,
  };

  for (const [key, blocks] of saved?.blocks ?? []) {
    const cell = cells.at(key);
    if (!cell) throw new Error('This hill was saved from another one');
    const loaded = blocks.map((one) => loadBlock(one, cells));
    standing.set(key, loaded);
    changed.set(key, loaded);
  }
  // Whatever was put in another's place laid its surroundings bare. A crack or a scratch did not.
  for (const [key, blocks] of changed) {
    const { pieces } = cells.at(key)!;
    if (blocks.length !== pieces.length || blocks.some((one) => one.cuts.length || one.heat01 > 0)) for (const { solid } of pieces) show(solid.min, solid.max);
    if (dug(cells.at(key)!)) for (const { solid } of pieces) airIn(solid.min, solid.max);
  }
  return mass;
}

export function loadBlock([id, key, piece, cuts, open, heat01, owedM3]: SavedBlock, cells: Pick<Cells, 'at'>): Block {
  const cell = cells.at(key);
  const block = cell && blockOf(id, cell, piece, cuts, open, heat01, owedM3);
  if (!block) throw new Error('This hill was saved from another one');
  return block;
}
