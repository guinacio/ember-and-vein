/**
 * Rock as triangles (docs/07 §5). What the core reckons with is a flat-sided block; what is drawn is that block with the
 * relief of `relief.ts` on it. Every corner carries its true place too, so that whoever points at the rock means the block
 * they see. A face stands out of the true one, and from its outline a side runs back into the rock: so there is no gap to
 * look through, however unlike two neighbours are.
 */
import { PLANES, ROCK, type RockBody, type RockChunk, type Vec3 } from '../contracts/rock';
import { SITE } from '../contracts/site';
import type { Cell } from './cells';
import type { Box } from './hill';
import { chunkAt, chunkKey, gapeOf, type Block, type RockMass } from './mass';
import { relief01, reliefOf, wander, type Relief } from './relief';
import { areaOf, clipLoop, middleOf, type Face } from './solid';
import { add, cross, dot, length, scale, sub, unit } from './vec';

/** Depth of a groove, and width of the rim that slopes into it, where the rock is drawn as flat as it is (m). */
const GROOVE_M = 0.006, GROOVE_RIM_M = 0.011;
/** Sides longer than this are halved, until none is (m). */
const SIDE_M = 0.19;
/** How far behind the true face its sides reach (m). */
const BEHIND_M = 0.05;
/** A loose block is drawn within its true shape: of its thinnest side, no more than this goes. */
const LOOSE_01 = 0.12;
/** The side of a face that stands out is rock down to here, and then crack (m). */
const LIP_M = 0.03;
/** So near to a point another block lies against it (m). */
const TOUCHES_M = 0.02;
/** Far from any crack (m). */
const NO_CRACK_M = 1;

/** In this order they are sent: for the eye, for both, for shadows alone. A shadow needs no more of a face than its corners. */
const EYE = 0, BOTH = 1, SHADOW = 2;

/** Triangles, three corners each. `rest`: where the corner is for the core. */
class Soup {
  positions: number[] = [];
  normals: number[] = [];
  rest: number[] = [];
  outline: number[] = [];
  gapes: number[] = [];
  planes: number[] = [];
  /** What each triangle is for, as an index into `FOR`. */
  uses: number[] = [];

  triangle(plane: number, use: number): void {
    this.planes.push(plane);
    this.uses.push(use);
  }
  corner(p: Vec3, n: Vec3, rest: Vec3, outlineM: number, gapes01 = 0): void {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.rest.push(rest[0], rest[1], rest[2]);
    this.outline.push(outlineM);
    this.gapes.push(gapes01 * 255);
  }
  /** Drawn where it is. */
  polygon(loop: readonly Vec3[], n: Vec3, plane: number, outlineM: readonly number[] | number): void {
    for (let i = 1; i + 1 < loop.length; i++) {
      for (const k of [0, i, i + 1]) this.corner(loop[k]!, n, loop[k]!, typeof outlineM === 'number' ? outlineM : outlineM[k]!);
      this.triangle(plane, BOTH);
    }
  }
}

const groundOf = ({ cell, heat01 }: Block) => [cell.row, Math.round(cell.ore01 * 255), Math.round(cell.wet01 * 255), Math.round(heat01 * 255)];
const near = (a: Vec3, b: Vec3) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;

/** The faces of a block that show, as flat as they are, with rims that slope into the cracks: for the yard, and for earth. */
function plainShell(block: Block, shown: readonly Face[], soup: Soup): void {
  // A corner goes back along every face that shows there, so that the rims of one block meet.
  const back = (p: Vec3): Vec3 => {
    const at = shown.filter((one) => one.loop.some((q) => near(p, q)));
    return add(p, at.reduce<Vec3>((sum, one) => add(sum, one.n), [0, 0, 0]), -GROOVE_M / Math.max(1, at.length));
  };
  for (const face of shown) {
    const plane = PLANES.indexOf(block.planes[face.plane]!.kind);
    const { loop, n } = face, middle = middleOf(loop);
    // Earth lies close: it has no cracks to show.
    if (block.cell.layer.soft) {
      soup.polygon(loop, n, plane, NO_CRACK_M);
      continue;
    }
    const inner = loop.map((p): Vec3 => {
      const to = sub(middle, p), far = length(to);
      return add(p, to, Math.min(0.35, (GROOVE_RIM_M * 1.4) / Math.max(far, 1e-6)));
    });
    const rim = loop.map(back), innerM = inner.map((p) => toOutline(p, loop));
    // From the middle out, so that how far it is to the outline is true everywhere.
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      soup.polygon([middle, inner[i]!, inner[j]!], n, plane, [toOutline(middle, loop), innerM[i]!, innerM[j]!]);
      const quad = [rim[i]!, rim[j]!, inner[j]!, inner[i]!];
      const slope = cross(sub(quad[1]!, quad[0]!), sub(quad[3]!, quad[0]!));
      // Lit as steep as it is, it would look like the bevel of a tile.
      if (length(slope) > 1e-9) soup.polygon(quad, unit(add(n, unit(slope), 0.1)), plane, [0, 0, innerM[j]!, innerM[i]!]);
    }
  }
}

/** From a point of a face to the nearest side of its outline (m). */
const toOutline = (p: Vec3, loop: readonly Vec3[]): number => nearestSide(p, loop).awayM;
function nearestSide(p: Vec3, loop: readonly Vec3[]): { side: number; awayM: number } {
  let awayM = Infinity, side = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!, along = sub(loop[(i + 1) % loop.length]!, a), to = sub(p, a);
    const t = Math.min(1, Math.max(0, dot(to, along) / Math.max(1e-12, dot(along, along))));
    const far = length(sub(to, scale(along, t)));
    if (far < awayM) [awayM, side] = [far, i];
  }
  return { side, awayM };
}

interface Corner { rest: Vec3; outlineM: number; gapes01: number; at: Vec3; smooth: [number, number, number] }

/**
 * The faces of a block that show, with relief. `touched`: another block lies against it at this point, so of an edge there
 * nothing has crumbled, or one could look in between the two. `loose`: all of it lies within the true block.
 */
function roughShell(block: Block, shown: readonly Face[], soup: Soup, openings: readonly Box[], touched: (p: Vec3) => boolean, loose: boolean): void {
  const { solid, cell, piece, planes } = block;
  const seed = cell.key * 16 + piece;
  const by = relief01(loose ? solid.centre[0] : solid.max[0]);
  const reliefs = shown.map((face): Relief => reliefOf({ n: face.n, kind: planes[face.plane]!.kind, middle: middleOf(face.loop), seed }, loose ? [] : openings));
  const thinM = Math.min(...[0, 1, 2].map((i) => solid.max[i]! - solid.min[i]!));
  const mostM = Math.max(...reliefs.map((one) => one.mostM));
  const share = loose ? Math.min(1, (LOOSE_01 * thinM) / mostM) : 1;
  const stands = (f: number, p: Vec3, gapes01: number, arris: boolean) => {
    const { at, mostM: own } = reliefs[f]!;
    return loose ? by * share * Math.min(0, at(p, gapes01, arris) - own) : relief01(p[0]) * at(p, gapes01, arris);
  };
  const base = (p: Vec3) => wander(p, loose ? by * share * 0.5 : relief01(p[0]));
  /** Sides of the outline that two of the faces share. */
  const shares = shown.map((face, f) => face.loop.map((a, i) => {
    const b = face.loop[(i + 1) % face.loop.length]!;
    return shown.findIndex((other, o) => o !== f && other.loop.some((q) => near(q, a)) && other.loop.some((q) => near(q, b)));
  }));
  /** How open the crack is that runs into the rock from each side of the outline. Where the block itself turns a corner there is none. */
  const gapes = shown.map((face, f) => face.loop.map((a, i) => {
    if (shares[f]![i]! >= 0) return 0;
    const b = face.loop[(i + 1) % face.loop.length]!;
    const beyond = solid.faces.find((other) => other !== face && other.loop.some((q) => near(q, a)) && other.loop.some((q) => near(q, b)));
    return beyond ? gapeOf(block.open[beyond.plane]!) : 0;
  }));
  shown.forEach((face, f) => {
    const { loop, n } = face, plane = PLANES.indexOf(planes[face.plane]!.kind), middle = middleOf(loop);
    const corners: Corner[] = [];
    /** `sides`: the sides of the outline that the point lies on. */
    const put = (rest: Vec3, sides: readonly number[]): number => {
      const { side, awayM } = nearestSide(rest, loop), gapes01 = sides.length ? Math.max(...sides.map((one) => gapes[f]![one]!)) : gapes[f]![side]!;
      // It goes out with every face of the block that shows there, and is the same point in each of them.
      const others = sides.length > 1 ? shown.flatMap((one, o) => (o !== f && one.loop.some((q) => near(q, rest)) ? [o] : [])) : sides.map((one) => shares[f]![one]!).filter((o) => o >= 0);
      const arris = others.length > 0, crumbles = sides.length ? gapes01 : 0;
      const least = arris && touched(rest) ? 0 : -Infinity;
      const out = (o: number) => Math.max(least, stands(o, rest, arris ? 0 : crumbles, arris));
      let at = add(base(rest), n, out(f));
      for (const o of others) at = add(at, shown[o]!.n, out(o));
      return corners.push({ rest, outlineM: sides.length ? 0 : awayM, gapes01, at, smooth: [0, 0, 0] }) - 1;
    };
    const size = loop.length;
    const heart = put(middle, []), outer = loop.map((p, i) => put(p, [i, (i + size - 1) % size]));
    // What is halved follows from the side alone, so two triangles never disagree about the one they share.
    const halves = new Map<number, number>(), sideOf = new Map<number, number>();
    const pair = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b);
    outer.forEach((a, i) => sideOf.set(pair(a, outer[(i + 1) % size]!), i));
    const half = (a: number, b: number): number => {
      const key = pair(a, b), was = halves.get(key);
      if (was !== undefined) return was;
      const p = corners[a]!.rest, q = corners[b]!.rest;
      if (length(sub(p, q)) <= SIDE_M) {
        halves.set(key, -1);
        return -1;
      }
      const side = sideOf.get(key), mid = put(scale(add(p, q), 0.5), side === undefined ? [] : [side]);
      if (side !== undefined) {
        sideOf.delete(key);
        sideOf.set(pair(a, mid), side).set(pair(mid, b), side);
      }
      halves.set(key, mid);
      return mid;
    };
    const triangles: [number, number, number][] = [];
    const split = (a: number, b: number, c: number): void => {
      const ab = half(a, b), bc = half(b, c), ca = half(c, a);
      if (ab < 0 && bc < 0 && ca < 0) return void triangles.push([a, b, c]);
      // One side at a time, the halved one opposite the corner that is kept.
      if (ab >= 0 && bc >= 0 && ca >= 0) return split(a, ab, ca), split(ab, b, bc), split(ca, bc, c), split(ab, bc, ca);
      if (ab >= 0) return split(a, ab, c), split(ab, b, c);
      if (bc >= 0) return split(b, bc, a), split(bc, c, a);
      return split(c, ca, b), split(ca, a, b);
    };
    for (let i = 0; i < size; i++) split(heart, outer[i]!, outer[(i + 1) % size]!);
    const flats = triangles.map(([a, b, c]): Vec3 => {
      const flat = cross(sub(corners[b]!.at, corners[a]!.at), sub(corners[c]!.at, corners[a]!.at));
      for (const k of [a, b, c]) for (let i = 0; i < 3; i++) corners[k]!.smooth[i]! += flat[i]!;
      return length(flat) > 1e-10 ? unit(flat) : n;
    });
    // Between a cut gem and a pebble.
    triangles.forEach((three, t) => {
      for (const k of three) {
        const { at, smooth, rest, outlineM, gapes01 } = corners[k]!;
        soup.corner(at, unit(add(scale(flats[t]!, 0.45), unit(smooth), 0.55)), rest, outlineM, gapes01);
      }
      soup.triangle(plane, loose ? BOTH : EYE);
    });
    if (!loose) for (let i = 0; i < size; i++) {
      for (const k of [heart, outer[i]!, outer[(i + 1) % size]!]) soup.corner(corners[k]!.at, n, corners[k]!.rest, 0);
      soup.triangle(plane, SHADOW);
    }
    /** The side that runs from a part of the outline back into the rock. */
    const wall = (from: Corner, to: Corner, side: number, use: number) => {
      // Anticlockwise round the face, as the outline runs.
      const [a, b] = dot(sub(to.rest, from.rest), sub(loop[(side + 1) % size]!, loop[side]!)) < 0 ? [to, from] : [from, to];
      const [a1, b1] = [a, b].map(({ rest }) => add(base(rest), n, -BEHIND_M)) as [Vec3, Vec3];
      const out = cross(sub(b.at, a.at), n), side1 = length(out) > 1e-9 ? unit(out) : n;
      const lit = unit(add(side1, n, 0.35));
      for (const three of [[a.at, a1, b1], [a.at, b1, b.at]] as const) {
        for (const p of three) {
          const top = p === a.at || p === b.at, { rest } = p === a.at || p === a1 ? a : b;
          // For the core it is the border of the face, and no more than a line would have no side to strike.
          soup.corner(p, top ? lit : side1, top ? add(rest, sub(middle, rest), 0.04) : rest, top ? LIP_M : 0, a.gapes01);
        }
        soup.triangle(plane, use);
      }
    };
    for (const [key, side] of sideOf) if (shares[f]![side]! < 0) wall(corners[Math.floor(key / 65536)]!, corners[key % 65536]!, side, loose ? BOTH : EYE);
    if (!loose) outer.forEach((a, i) => shares[f]![i]! < 0 && wall(corners[a]!, corners[outer[(i + 1) % size]!]!, i, SHADOW));
  });
}
const touchedAt = (mass: RockMass, block: Block, p: Vec3): boolean =>
  mass.near(add(p, [1, 1, 1], -TOUCHES_M), add(p, [1, 1, 1], TOUCHES_M)).some((one) => one !== block && one.solid.faces.every(({ n, loop }) => dot(n, p) <= dot(n, loop[0]!) + TOUCHES_M));
/** Rock that stands before the lining's end, and out in the yard, is drawn flat. */
const isPlain = ({ cell, solid }: Block) => cell.layer.soft === true || solid.max[0] <= SITE.adit.linedToX;

/** Triangles in the arrays they are sent in. `uses`: how many there are of each use, which lie one use after another. */
type Buffers = Pick<RockChunk, 'positions' | 'normals' | 'ground' | 'planes' | 'blocks' | 'rest' | 'outline' | 'gapes'> & { uses: readonly number[] };
type Shape = Omit<Buffers, 'ground'>;
const PER_TRIANGLE = { positions: 9, normals: 9, rest: 9, outline: 3, gapes: 3, ground: 12, planes: 1, blocks: 1 } as const;
const PARTS = Object.keys(PER_TRIANGLE) as (keyof typeof PER_TRIANGLE)[];
/** Some of the triangles, sorted by their use. */
function shapeOf(soup: Soup, block: number, list: readonly number[] = soup.planes.map((_, t) => t)): Shape {
  const sorted = [EYE, BOTH, SHADOW].map((use) => list.filter((t) => soup.uses[t] === use)), all = sorted.flat();
  const pick = <T extends Float32Array | Uint8Array>(out: T, from: readonly number[], each: number): T => {
    all.forEach((t, i) => {
      for (let k = 0; k < each; k++) out[i * each + k] = from[t * each + k]!;
    });
    return out;
  };
  const count = all.length;
  return {
    positions: pick(new Float32Array(count * 9), soup.positions, 9), normals: pick(new Float32Array(count * 9), soup.normals, 9), rest: pick(new Float32Array(count * 9), soup.rest, 9),
    outline: pick(new Float32Array(count * 3), soup.outline, 3), gapes: pick(new Uint8Array(count * 3), soup.gapes, 3), planes: pick(new Uint8Array(count), soup.planes, 1),
    blocks: new Uint32Array(count).fill(block), uses: sorted.map((one) => one.length),
  };
}
const grounded = (shape: Shape, ground: readonly number[]): Buffers => {
  const all = new Uint8Array(shape.planes.length * 12);
  for (let i = 0; i < all.length; i++) all[i] = ground[i & 3]!;
  return { ...shape, ground: all };
};
/**
 * What a chunk is drawn from: for each block that shows there, its faces, and the walls at the hill's end. A part is the
 * same object for as long as it looks the same, so two of these are alike if their parts are.
 */
export type ChunkParts = readonly Buffers[];
export const sameParts = (a: ChunkParts, b: ChunkParts) => a.length === b.length && a.every((part, i) => part === b[i]);

function joined(parts: ChunkParts): Buffers {
  const uses = [EYE, BOTH, SHADOW].map((use) => parts.reduce((sum, part) => sum + part.uses[use]!, 0)), count = uses[0]! + uses[1]! + uses[2]!;
  const out: Buffers = {
    positions: new Float32Array(count * 9), normals: new Float32Array(count * 9), rest: new Float32Array(count * 9), outline: new Float32Array(count * 3), gapes: new Uint8Array(count * 3),
    ground: new Uint8Array(count * 12), planes: new Uint8Array(count), blocks: new Uint32Array(count), uses,
  };
  const at = [0, uses[0]!, uses[0]! + uses[1]!];
  for (const part of parts) {
    let from = 0;
    part.uses.forEach((n, use) => {
      if (n) for (const name of PARTS) out[name].set(part[name].subarray(from * PER_TRIANGLE[name], (from + n) * PER_TRIANGLE[name]), at[use]! * PER_TRIANGLE[name]);
      from += n;
      at[use]! += n;
    });
  }
  return out;
}
/** Triangles of a shape by the chunk that the middle of each truly lies in: none is cut, so none shows a seam. */
function byChunk(soup: Soup, block: number): Map<number, Shape> {
  const lists = new Map<number, number[]>(), { rest } = soup;
  const at = (t: number, i: number) => Math.floor((rest[t * 9 + i]! + rest[t * 9 + 3 + i]! + rest[t * 9 + 6 + i]!) / 3 / ROCK.chunkM);
  for (let t = 0; t < soup.planes.length; t++) {
    const key = chunkKey(at(t, 0), at(t, 1), at(t, 2)), list = lists.get(key);
    if (list) list.push(t);
    else lists.set(key, [t]);
  }
  return new Map([...lists].map(([key, list]) => [key, shapeOf(soup, block, list)]));
}
const alike = (a: Shape, b: Shape) => a.positions.length === b.positions.length
  && a.positions.every((v, i) => v === b.positions[i]) && a.gapes.every((v, i) => v === b.gapes[i]) && a.outline.every((v, i) => v === b.outline[i]);

/** What a block shows in each chunk, and what that depends on: which of its faces are bare, how far its cracks gape, and its heat. Most of a chunk is as it was. */
const drawn = new WeakMap<Block, { as: string; heat: number; shapes: Map<number, Shape>; parts: Map<number, Buffers> }>();
/** The walls left behind the blocks of a cell, by chunk. */
const walls = new WeakMap<readonly Block[], Map<number, Buffers | null>>();
const SHOWS_M2 = 1e-4;

/** The parts of a chunk as it stands, or null if it has neither open space nor faces. */
export function partsOf(mass: RockMass, key: number): ChunkParts | null {
  const at = chunkAt(key);
  const min = at.map((c) => c * ROCK.chunkM), max = at.map((c) => (c + 1) * ROCK.chunkM);
  const shown: Buffers[] = [];
  const inside = (loop: Vec3[]): Vec3[] => {
    let out = loop;
    for (let i = 0; i < 3 && out.length; i++) {
      const n = [0, 1, 2].map((k) => Number(k === i)) as unknown as Vec3;
      if (out.some((p) => p[i]! > max[i]!)) out = clipLoop(out, n, max[i]!);
      if (out.some((p) => p[i]! < min[i]!)) out = clipLoop(out, scale(n, -1), -min[i]!);
    }
    return out;
  };
  /** Null: nothing of the block shows here. */
  const draw = (block: Block): Buffers | null => {
    const { seen } = mass.touch(block), shows = (face: number) => seen[face]! > SHOWS_M2;
    const as = `${seen.map((_, i) => Number(shows(i))).join('')} ${block.open.map(gapeOf).join()}`, heat = Math.round(block.heat01 * 255);
    let was = drawn.get(block);
    if (was?.as !== as) {
      const soup = new Soup(), shown = block.solid.faces.filter((_, i) => shows(i));
      if (shown.length) isPlain(block) ? plainShell(block, shown, soup) : roughShell(block, shown, soup, mass.hill.openings, (p) => touchedAt(mass, block, p), false);
      const shapes = byChunk(soup, block.id >>> 0), parts = new Map<number, Buffers>();
      // What changed may show in another chunk only, or nowhere: here all is as it was.
      for (const [at, shape] of shapes) {
        const old = was?.shapes.get(at);
        if (!old || !alike(shape, old)) continue;
        shapes.set(at, old);
        const part = was!.parts.get(at);
        if (part && was!.heat === heat) parts.set(at, part);
      }
      drawn.set(block, (was = { as, heat, shapes, parts }));
    } else if (was.heat !== heat) drawn.set(block, (was = { ...was, heat, parts: new Map() }));
    const shape = was.shapes.get(key);
    if (!shape?.planes.length) return null;
    let part = was.parts.get(key);
    if (!part) was.parts.set(key, (part = grounded(shape, groundOf(block))));
    return part;
  };
  /** Null: the hill does not end here. */
  const wallOf = (cell: Cell): Buffers | null => {
    const wall = new Soup();
    for (const piece of cell.pieces) for (const face of piece.solid.faces) {
      const plane = piece.planes[face.plane]!;
      if (!plane.outside) continue;
      const covered = mass.blocks(cell).reduce((sum, { solid, planes }) => sum + solid.faces.reduce((a, one: Face) => (planes[one.plane] === plane ? a + areaOf(one.loop, one.n) : a), 0), 0);
      if (covered > areaOf(face.loop, face.n) * 0.98) continue;
      wall.polygon(inside([...face.loop].reverse()), scale(face.n, -1), PLANES.indexOf('cut'), NO_CRACK_M);
    }
    return wall.planes.length ? grounded(shapeOf(wall, (cell.key * 16) >>> 0), [cell.row, 0, Math.round(cell.wet01 * 255), 0]) : null;
  };
  const touched = mass.touched();
  for (const cell of mass.shown(key)) {
    const blocks = mass.blocks(cell);
    for (const block of blocks) {
      const part = draw(block);
      if (part) shown.push(part);
    }
    // Where the hill ends, what stood against its end leaves a wall behind.
    if (!touched.has(cell.key)) continue;
    let ends = walls.get(blocks);
    if (!ends) walls.set(blocks, (ends = new Map()));
    let wall = ends.get(key);
    if (wall === undefined) ends.set(key, (wall = wallOf(cell)));
    if (wall) shown.push(wall);
  }
  return shown.length || mass.grid(key) ? shown : null;
}
/** A chunk made of its parts. `open` is added by the caller. */
export function meshOf(key: number, parts: ChunkParts): Omit<RockChunk, 'open'> {
  const at = chunkAt(key), { uses: [eye, both], ...buffers } = joined(parts);
  return { key: [at[0], at[1], at[2]], ...buffers, seen: eye! + both!, castsFrom: eye! };
}

/** A loose block's own shape, about its centre of mass. */
export function meshBlock(block: Block): NonNullable<RockBody['mesh']> {
  const soup = new Soup(), { faces, centre } = block.solid;
  if (isPlain(block)) plainShell(block, faces, soup);
  else roughShell(block, faces, soup, [], () => false, true);
  for (const list of [soup.positions, soup.rest]) for (let i = 0; i < list.length; i++) list[i]! -= centre[i % 3]!;
  const { blocks: _b, uses: _u, ...mesh } = grounded(shapeOf(soup, 0), groundOf(block));
  return mesh;
}
