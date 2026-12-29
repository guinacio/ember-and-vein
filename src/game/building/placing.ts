/**
 * Where furniture may stand (docs/05 §5.1): on free floor or a free stretch of wall, and never so that somebody cannot
 * get by. The ways to the door and the stations stay 0.7 m wide.
 */
import type { FloorBox } from '../../contracts/world';
import type { Footprint } from './builds';

export const WAY_M = 0.7;
const CELL = 0.1;

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** A quarter turn: 0 has the front toward +z. */
  yaw: number;
}
export interface Surroundings {
  /** The room or the yard. */
  bounds: FloorBox;
  /** What stands there, to the edge. */
  obstacles: readonly FloorBox[];
  /** Somebody could walk here. Null: not asked, `keepFree` says it all (the yard). */
  walkable: ((x: number, z: number) => boolean) | null;
  /** Where one stands to use the door and each station. Those that can be reached now must stay so. The first is the door. */
  stands: readonly { x: number; z: number; name: string }[];
  /** Ground that is always kept clear. */
  keepFree: readonly (FloorBox & { why: string })[];
  /** What already hangs on or is let into the walls, with its heights. */
  onWalls: readonly (FloorBox & { minY: number; maxY: number })[];
  player: { x: number; z: number };
}

/** The ground it covers. */
export function covers({ widthM, depthM }: Pick<Footprint, 'widthM' | 'depthM'>, { x, z, yaw }: Pick<Spot, 'x' | 'z' | 'yaw'>): FloorBox {
  const turned = Math.abs(Math.sin(yaw)) > 0.5;
  const [w, d] = turned ? [depthM, widthM] : [widthM, depthM];
  return { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
}
const EDGE = 1e-6;
export const overlap = (a: FloorBox, b: FloorBox, gap = 0): boolean =>
  a.minX < b.maxX + gap - EDGE && a.maxX > b.minX - gap + EDGE && a.minZ < b.maxZ + gap - EDGE && a.maxZ > b.minZ - gap + EDGE;
const inside = (a: FloorBox, b: FloorBox): boolean =>
  a.minX >= b.minX - EDGE && a.maxX <= b.maxX + EDGE && a.minZ >= b.minZ - EDGE && a.maxZ <= b.maxZ + EDGE;
const away = (x: number, z: number, box: FloorBox): number =>
  Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));

/** Turned and pushed against the nearest wall of the room, with its back to it. */
export function toWall(size: Footprint, x: number, z: number, room: FloorBox): Omit<Spot, 'y'> {
  const walls = [
    { d: z - room.minZ, yaw: 0 }, { d: room.maxZ - z, yaw: Math.PI }, { d: x - room.minX, yaw: Math.PI / 2 }, { d: room.maxX - x, yaw: -Math.PI / 2 },
  ].sort((a, b) => a.d - b.d);
  const { yaw } = walls[0]!;
  const half = size.widthM / 2, back = size.depthM / 2;
  const keep = (v: number, lo: number, hi: number) => Math.min(hi - half, Math.max(lo + half, v));
  if (yaw === 0 || yaw === Math.PI) return { x: keep(x, room.minX, room.maxX), z: yaw === 0 ? room.minZ + back : room.maxZ - back, yaw };
  return { x: yaw > 0 ? room.minX + back : room.maxX - back, z: keep(z, room.minZ, room.maxZ), yaw };
}

/** Why it cannot go there, in words, or null. */
export function whyNot(size: Footprint, spot: Spot, around: Surroundings): string | null {
  const box = covers(size, spot);
  if (!inside(box, around.bounds)) return 'It does not fit there.';
  if (size.on === 'hung') {
    const [low, high] = [spot.y, spot.y + size.heightM];
    return around.onWalls.some((one) => overlap(box, one) && low < one.maxY && high > one.minY) ? 'There is something on that wall already.' : null;
  }
  if (around.obstacles.some((one) => overlap(box, one))) return 'Something stands there already.';
  if (away(around.player.x, around.player.z, box) < WAY_M / 2) return 'You are standing in its place.';
  const kept = around.keepFree.find((one) => overlap(box, one));
  if (kept) return kept.why;
  const cut = around.walkable && cutOff(box, around);
  return cut ? `It would block the ${cut}.` : null;
}

/** The first stand that `box` would cut off from the door for a way `WAY_M` wide, or null. */
function cutOff(box: FloorBox, { bounds, walkable, stands }: Surroundings): string | null {
  const nx = Math.round((bounds.maxX - bounds.minX) / CELL), nz = Math.round((bounds.maxZ - bounds.minZ) / CELL);
  const middle = (i: number) => [bounds.minX + ((i % nx) + 0.5) * CELL, bounds.minZ + (Math.floor(i / nx) + 0.5) * CELL] as const;
  const open = new Uint8Array(nx * nz);
  for (let i = 0; i < open.length; i++) open[i] = Number(walkable!(...middle(i)));
  const cellOf = ({ x, z }: { x: number; z: number }) => {
    const cx = Math.min(nx - 1, Math.max(0, Math.floor((x - bounds.minX) / CELL))), cz = Math.min(nz - 1, Math.max(0, Math.floor((z - bounds.minZ) / CELL)));
    return cz * nx + cx;
  };
  /** Cells somebody can get to from the door. */
  const reach = (blocked: FloorBox | null): Uint8Array => {
    const seen = new Uint8Array(open.length);
    const free = (i: number) => open[i] === 1 && !seen[i] && (!blocked || away(...middle(i), blocked) >= WAY_M / 2);
    const queue: number[] = [];
    const visit = (i: number) => {
      if (!free(i)) return;
      seen[i] = 1;
      queue.push(i);
    };
    visit(cellOf(stands[0]!));
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      const cx = i % nx;
      if (cx > 0) visit(i - 1);
      if (cx < nx - 1) visit(i + 1);
      if (i >= nx) visit(i - nx);
      if (i + nx < open.length) visit(i + nx);
    }
    return seen;
  };
  const before = reach(null), after = reach(box);
  return stands.find((one) => before[cellOf(one)] && !after[cellOf(one)])?.name ?? null;
}
