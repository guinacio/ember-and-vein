/** What every part of the core works on: the standing rock, what lies loose, the holes in both, and what is said about it. */
import type { RockEvent, Vec3 } from '../contracts/rock';
import type { ToolEdge } from '../contracts/tool';
import { toBody, toWorld, type Bodies, type Body } from './bodies';
import type { Layer } from './hill';
import { comes, wayOut, type Way } from './hold';
import { cutBlock, kgOf, massOf, type Block, type RockMass } from './mass';
import { rayInto, type Plane } from './solid';
import { add, chance, dot, scale, turned, inverse } from './vec';

export interface Hole {
  id: number;
  /** The loose block it is in, or null for standing rock. `at` and `dir` are in the block's own frame. */
  body: number | null;
  at: Vec3;
  dir: Vec3;
  depthM: number;
  radiusM: number;
  /** 0 clean, 1 packed. */
  dust01: number;
  jammed: boolean;
  wedge: { forceN: number; load01: number; bentRad: number; edge: ToolEdge } | null;
}

type Told = RockEvent extends infer E ? (E extends RockEvent ? Omit<E, 'tick'> : never) : never;

export interface World {
  mass: RockMass;
  bodies: Bodies;
  holes: Map<number, Hole>;
  drillGain: number;
  /** Where the player's feet are, how tall they stand, and whether the lamp burns. */
  player: { at: Vec3; heightM: number; lampLit: boolean };
  /** Cells whose blocks must be tested again: something near them changed. In order. */
  unsure: Set<number>;
  /** Places where the open space changed, for the roof. */
  opened: Vec3[];
  tell(event: Told): void;
  /** A number 0..1 that depends only on how many times it was asked. */
  lot(): number;
  lots: number;
}

export const bySeq = (seq?: number) => (seq === undefined ? {} : { seq });

/** Something changed in this box: what stands or lies near it may move. */
export function unsettle(world: World, min: Vec3, max: Vec3): void {
  for (const block of world.mass.near(add(min, [1, 1, 1], -0.02), add(max, [1, 1, 1], 0.02))) world.unsure.add(block.cell.key);
  world.bodies.disturb(min, max);
}

/** A block leaves the rock and becomes a loose one, or a heap if it is only earth. */
export function free(world: World, block: Block, way: Pick<Way, 'dir'>, seq?: number, speedMps = 0.3): Body {
  const { mass, bodies } = world;
  // Asked before the rock forgets what stood round it.
  const { solid } = block;
  const at = solid.centre, massKg = massOf(block), holes = holesIn(world, block, null);
  const soft = block.cell.layer.soft || massKg < 4;
  let body: Body;
  if (soft) {
    mass.replace(block, []);
    body = bodies.pour(kgOf(solid.volume, block.cell), at);
  } else {
    body = bodies.loosen(block, way.dir, speedMps);
    mass.replace(block, []);
  }
  world.opened.push(at);
  unsettle(world, solid.min, solid.max);
  world.tell({ type: 'freed', body: body.id, at, massKg, ...bySeq(seq) });
  if (soft) loseHoles(world, holes, body.at, seq);
  else for (const hole of holes) hole.body = body.id;
  if (soft) world.tell({ type: 'landed', body: body.id, at: body.at, massKg, speedMps: Math.sqrt(19.62 * Math.max(0, at[1] - body.at[1])), ...bySeq(seq) });
  return body;
}

/** Tests a block, and lets it go if nothing holds it any more. */
export function tryFree(world: World, block: Block, push?: Vec3, seq?: number): Way | null {
  const way = wayOut(world.mass, block, push);
  if (way && comes(way)) free(world, block, way, seq);
  return way;
}

/** Tests again what something near it changed, so many cells at a time, or all of it for as long as anything comes. */
export function tryUnsure(world: World, cells = Infinity): void {
  for (const key of world.unsure) {
    if (cells-- <= 0) break;
    world.unsure.delete(key);
    for (const block of [...world.mass.blocks(world.mass.cells.at(key)!)]) tryFree(world, block);
  }
}

/** A block falls on somebody: it lands broken where it hung. */
export function bury(world: World, block: Block, at: Vec3): void {
  const holes = holesIn(world, block, null);
  world.mass.replace(block, []);
  loseHoles(world, holes, world.bodies.pour(kgOf(block.solid.volume, block.cell), at).at);
  world.opened.push(at);
  unsettle(world, block.solid.min, block.solid.max);
}

/** Rock beaten to pieces: part of its ore is lost as dust. */
export function crushed(volume: number, block: Block): Record<string, number> {
  const { ore, dust01, dustAs } = block.cell.layer;
  const kg = kgOf(volume, block.cell);
  if (ore && dustAs) {
    const dust = kg[ore.stuff]! * dust01;
    kg[ore.stuff]! -= dust;
    kg[dustAs] = (kg[dustAs] ?? 0) + dust;
  }
  return kg;
}

/** Takes a corner off a block, standing or loose, and pours it out at `at`. Gives what fell. */
export function chip(world: World, block: Block, body: Body | null, plane: Plane, at: Vec3, seq?: number): Record<string, number> {
  const holes = holesIn(world, block, body);
  let left = cutBlock(block, plane);
  // The last lump of a block goes with the chips.
  if (left && massOf(left) < 4) left = null;
  const kg = crushed(block.solid.volume - (left?.solid.volume ?? 0), block);
  if (left) left.owedM3 = 0;
  if (body) {
    if (left) {
      const was = block.solid.centre;
      body.at = add(body.at, turned(body.turn, add(left.solid.centre, was, -1)));
      Object.assign(body, { block: left, kg: kgOf(left.solid.volume, left.cell), resting: false, quietTicks: 0, ageS: 0 });
    } else world.bodies.all.delete(body.id);
  } else {
    world.mass.replace(block, left ? [left] : []);
    world.opened.push(at);
  }
  if (!body) unsettle(world, block.solid.min, block.solid.max);
  const heap = world.bodies.pour(kg, at);
  keepHoles(world, holes, left ? [left] : [], heap.at, seq);
  return kg;
}

// ---- whose hole it is

/** The holes in this rock. Asked before the rock changes: a hole drilled along a crack lies a hair from the block beside it. */
export function holesIn(world: World, block: Block, body: Body | null): Hole[] {
  const { min, max } = block.solid, near = ({ at }: Hole) => at.every((v, i) => v > min[i]! - 0.05 && v < max[i]! + 0.05);
  return [...world.holes.values()].filter((hole) => (body ? hole.body === body.id : hole.body === null && near(hole) && rockOf(world, hole)?.block === block));
}
/** These holes went with their rock. What stood in them lies at `at`. */
export function loseHoles(world: World, holes: readonly Hole[], at: Vec3, seq?: number): void {
  if (!holes.length) return;
  for (const { id } of holes) world.holes.delete(id);
  world.tell({ type: 'holesLost', holes: holes.map(({ id }) => id), at, ...bySeq(seq) });
}
/** The rock of these holes is another now: each keeps what is left round it, and those in none of it are lost at `at`. */
export function keepHoles(world: World, holes: readonly Hole[], now: readonly Block[], at: Vec3, seq?: number): void {
  loseHoles(world, holes.filter((hole) => {
    const depth = Math.min(...now.map(({ solid }) => rayInto(solid, add(hole.at, hole.dir, -0.01), hole.dir) ?? Infinity));
    if (depth >= hole.depthM - 0.01) return true;
    if (depth > 0.012) Object.assign(hole, { at: add(hole.at, hole.dir, depth - 0.01), depthM: hole.depthM - depth + 0.01 });
    return false;
  }), at, seq);
}

/** The rock a hole is in. */
export function rockOf(world: World, hole: Hole): { block: Block; body: Body | null } | null {
  if (hole.body !== null) {
    const body = world.bodies.all.get(hole.body);
    return body?.block ? { block: body.block, body } : null;
  }
  const block = world.mass.blockAt(add(hole.at, hole.dir, 0.012)) ?? world.mass.blockAt(add(hole.at, hole.dir, 0.03));
  return block ? { block, body: null } : null;
}
export const holeInWorld = (world: World, hole: Hole): { at: Vec3; dir: Vec3 } => {
  const body = hole.body === null ? null : world.bodies.all.get(hole.body);
  return body?.block ? { at: toWorld(body, hole.at), dir: turned(body.turn, hole.dir) } : { at: hole.at, dir: hole.dir };
};

/** What a tool points at, in the block's own frame. Loose blocks lie in front of the rock, so they come first. */
export function struck(world: World, at: Vec3, dir: Vec3): { block: Block; body: Body | null; at: Vec3; dir: Vec3; face: number } | null {
  const body = world.bodies.blockAt(at, dir);
  const block = body?.block ?? world.mass.blockAt(at, dir);
  if (!block) return null;
  const p = body ? toBody(body, at) : at, d = body ? turned(inverse(body.turn), dir) : dir;
  // The face it lies on, among those that look towards the hand.
  let face = -1, best = Infinity;
  block.solid.faces.forEach(({ n, loop }, i) => {
    const off = Math.abs(dot(n, loop[0]!) - dot(n, p)) + (dot(n, d) < 0 ? 0 : 0.05);
    if (off < best) [best, face] = [off, i];
  });
  return { block, body, at: p, dir: d, face };
}

/** Splits a block by a plane into two. The crack between them is open. */
export function split(world: World, block: Block, plane: Plane): Block[] {
  const back: Plane = { ...plane, n: scale(plane.n, -1), d: -plane.d };
  return [cutBlock(block, { ...plane, open01: 1 }), cutBlock(block, { ...back, open01: 1 }, world.mass.newId())].filter((one): one is Block => one !== null).map((one) => {
    one.owedM3 = 0;
    return one;
  });
}
/** Loose pieces a person can lay a wall with. */
export const isBuildingStone = (block: Block, layer: Layer = block.cell.layer): string | null => {
  const kg = massOf(block);
  if (!layer.builds || kg > 25 || kg < 9) return null;
  const { u, v, w } = block.cell.frame;
  let room = 1;
  for (const axis of [u, v, w]) {
    let min = Infinity, max = -Infinity;
    for (const { loop } of block.solid.faces) for (const p of loop) {
      min = Math.min(min, dot(axis, p));
      max = Math.max(max, dot(axis, p));
    }
    room *= max - min;
  }
  return block.solid.volume / room > 0.6 ? layer.builds : null;
};
export const lotOf = (n: number) => chance(n, 77);
