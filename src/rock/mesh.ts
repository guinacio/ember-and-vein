/**
 * Rock as triangles (docs/07 §5). A block's face stands a little proud of its cracks: its rim is broken back, so that
 * every bed and joint is a groove that catches the lamp from the side.
 */
import { PLANES, ROCK, type RockBody, type RockChunk, type Vec3 } from '../contracts/rock';
import { chunkAt, type Block, type RockMass, type Touch } from './mass';
import { areaOf, clipLoop, middleOf, type Face } from './solid';
import { add, cross, length, scale, sub, unit } from './vec';

/** Depth of a groove, and width of the rim that slopes into it (m). */
const GROOVE_M = 0.006, RIM_M = 0.011;

class Soup {
  positions: number[] = [];
  normals: number[] = [];
  ground: number[] = [];
  planes: number[] = [];
  blocks: number[] = [];

  polygon(loop: readonly Vec3[], n: Vec3, ground: readonly number[], plane: number, block: number): void {
    for (let i = 1; i + 1 < loop.length; i++) {
      for (const p of [loop[0]!, loop[i]!, loop[i + 1]!]) {
        this.positions.push(p[0], p[1], p[2]);
        this.normals.push(n[0], n[1], n[2]);
        this.ground.push(ground[0]!, ground[1]!, ground[2]!, ground[3]!);
      }
      this.planes.push(plane);
      this.blocks.push(block);
    }
  }
}

const groundOf = ({ cell, heat01 }: Block) => [cell.row, Math.round(cell.ore01 * 255), Math.round(cell.wet01 * 255), Math.round(heat01 * 255)];

/** The faces of a block that show, with their rims, as polygons. `shows` by index in `solid.faces`. */
function shell(block: Block, shows: (face: number) => boolean, emit: (loop: Vec3[], n: Vec3, plane: number) => void): void {
  const { faces } = block.solid;
  const shown = faces.filter((_, i) => shows(i));
  // A corner goes back along every face that shows there, so that the rims of one block meet.
  const back = (p: Vec3): Vec3 => {
    const at = shown.filter((one) => one.loop.some((q) => q === p || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 1e-6));
    return add(p, at.reduce<Vec3>((sum, one) => add(sum, one.n), [0, 0, 0]), -GROOVE_M / Math.max(1, at.length));
  };
  for (const face of shown) {
    const plane = PLANES.indexOf(block.planes[face.plane]!.kind);
    const { loop, n } = face, middle = middleOf(loop);
    // Earth lies close: it has no cracks to show.
    if (block.cell.layer.soft) {
      emit([...loop], n, plane);
      continue;
    }
    const inner = loop.map((p): Vec3 => {
      const to = sub(middle, p), far = length(to);
      return add(p, to, Math.min(0.35, (RIM_M * 1.4) / Math.max(far, 1e-6)));
    });
    const rim = loop.map(back);
    emit(inner, n, plane);
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      const quad = [rim[i]!, rim[j]!, inner[j]!, inner[i]!];
      const slope = cross(sub(quad[1]!, quad[0]!), sub(quad[3]!, quad[0]!));
      if (length(slope) > 1e-9) emit(quad, unit(slope), plane);
    }
  }
}

/** Triangles in the arrays they are sent in. */
type Buffers = Pick<RockChunk, 'positions' | 'normals' | 'ground' | 'planes' | 'blocks'>;
const buffersOf = (soup: Soup): Buffers => ({
  positions: new Float32Array(soup.positions), normals: new Float32Array(soup.normals), ground: new Uint8Array(soup.ground), planes: new Uint8Array(soup.planes), blocks: new Uint32Array(soup.blocks),
});
function joined(parts: readonly Buffers[]): Buffers {
  const triangles = parts.reduce((sum, { planes }) => sum + planes.length, 0);
  const out: Buffers = { positions: new Float32Array(triangles * 9), normals: new Float32Array(triangles * 9), ground: new Uint8Array(triangles * 12), planes: new Uint8Array(triangles), blocks: new Uint32Array(triangles) };
  let at = 0;
  for (const part of parts) {
    out.positions.set(part.positions, at * 9);
    out.normals.set(part.normals, at * 9);
    out.ground.set(part.ground, at * 12);
    out.planes.set(part.planes, at);
    out.blocks.set(part.blocks, at);
    at += part.planes.length;
  }
  return out;
}
/** What a block showed in a chunk, for as long as nothing round it changed: most of a chunk is as it was. */
const drawn = new WeakMap<Touch, Map<number, Buffers | null>>();

/** One chunk as it stands, or null if it has neither open space nor faces. `open` is added by the caller. */
export function meshChunk(mass: RockMass, key: number): Omit<RockChunk, 'open'> | null {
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
  const draw = (block: Block, { bare }: Touch): Buffers | null => {
    const { solid } = block;
    if ([0, 1, 2].some((i) => solid.max[i]! < min[i]! || solid.min[i]! > max[i]!) || !bare.some((area) => area > 1e-4)) return null;
    const soup = new Soup(), ground = groundOf(block);
    const whole = [0, 1, 2].every((i) => solid.min[i]! >= min[i]! && solid.max[i]! <= max[i]!);
    shell(block, (i) => bare[i]! > 1e-4, (loop, n, plane) => soup.polygon(whole ? loop : inside(loop), n, ground, plane, block.id >>> 0));
    return soup.planes.length ? buffersOf(soup) : null;
  };
  const touched = mass.touched();
  for (const cell of mass.shown(key)) {
    for (const block of mass.blocks(cell)) {
      const touch = mass.touch(block);
      let parts = drawn.get(touch);
      if (!parts) drawn.set(touch, (parts = new Map()));
      let part = parts.get(key);
      if (part === undefined) parts.set(key, (part = draw(block, touch)));
      if (part) shown.push(part);
    }
    // Where the hill ends, what stood against its end leaves a wall behind.
    if (touched.has(cell.key)) for (const piece of cell.pieces) for (const face of piece.solid.faces) {
      const plane = piece.planes[face.plane]!;
      if (!plane.outside) continue;
      const covered = mass.blocks(cell).reduce((sum, { solid, planes }) => sum + solid.faces.reduce((a, one: Face) => (planes[one.plane] === plane ? a + areaOf(one.loop, one.n) : a), 0), 0);
      if (covered > areaOf(face.loop, face.n) * 0.98) continue;
      const wall = new Soup();
      wall.polygon(inside([...face.loop].reverse()), scale(face.n, -1), [cell.row, 0, Math.round(cell.wet01 * 255), 0], PLANES.indexOf('cut'), (cell.key * 16) >>> 0);
      if (wall.planes.length) shown.push(buffersOf(wall));
    }
  }
  if (!shown.length && !mass.grid(key)) return null;
  return { key: [at[0], at[1], at[2]], ...joined(shown) };
}

/** A loose block's own shape, about its centre of mass. */
export function meshBlock(block: Block): NonNullable<RockBody['mesh']> {
  const soup = new Soup();
  const ground = groundOf(block), { centre } = block.solid;
  shell(block, () => true, (loop, n, plane) => soup.polygon(loop.map((p) => sub(p, centre)), n, ground, plane, 0));
  const { positions, normals, ground: grounds, planes } = buffersOf(soup);
  return { positions, normals, ground: grounds, planes };
}
