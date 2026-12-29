/**
 * Where things may lie. What the player's own work leaves on the floor never lies inside a wall, a build or the furniture,
 * and it is always where the player can walk up to it and take it again.
 */
import type * as THREE from 'three';
import { SITE } from '../../contracts/site';
import type { AreaHost } from '../areas/area';

/** Room over the floor for a thing and the hand that takes it (m). */
const LOW_M = 0.5;
/** A step up or down no higher than this is still the same floor (m). */
const LEVEL_M = 0.35;
const CELL_M = 0.25;
/** Between two things that lie beside each other (m). */
const APART_M = 0.03;
/** A long thing is turned by these where it does not fit as it was meant to lie, the least first. */
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4].map((n) => (n * Math.PI) / 8);

export interface Lies {
  x: number;
  z: number;
  yaw: number;
}
export type Pose = Lies & { y: number };

/** The floor a thing covers: along a line this far each way from its middle, and this far round that line (m). */
export interface Covers extends Lies {
  halfM: number;
  roundM: number;
}
/** What a thing covers that lies there, by its box as it is made: x along it, its middle anywhere. */
export function covers({ min, max }: Readonly<THREE.Box3>, { x, z, yaw }: Lies): Covers {
  const [cx, cz, halfX, halfZ] = [(min.x + max.x) / 2, (min.z + max.z) / 2, (max.x - min.x) / 2, (max.z - min.z) / 2];
  const roundM = Math.min(halfX, halfZ), halfM = Math.max(halfX, halfZ) - roundM;
  return {
    x: x + Math.cos(yaw) * cx + Math.sin(yaw) * cz, z: z - Math.sin(yaw) * cx + Math.cos(yaw) * cz,
    yaw: halfX >= halfZ ? yaw : yaw + Math.PI / 2, halfM, roundM,
  };
}
/** One lies on the other, or as good as touches it. */
export function overlap(a: Covers, b: Covers): boolean {
  const ends = ({ x, z, yaw, halfM }: Covers) => [1, -1].map((s) => [x + s * Math.cos(yaw) * halfM, z - s * Math.sin(yaw) * halfM] as const);
  const from = ([px, pz]: readonly [number, number], { x, z, yaw, halfM }: Covers) => {
    const [dx, dz] = [Math.cos(yaw), -Math.sin(yaw)];
    const along = Math.max(-halfM, Math.min(halfM, (px - x) * dx + (pz - z) * dz));
    return Math.hypot(px - x - along * dx, pz - z - along * dz);
  };
  const side = (p: readonly [number, number], { x, z, yaw }: Covers) => (p[0] - x) * Math.sin(yaw) + (p[1] - z) * Math.cos(yaw);
  const [a1, a2] = ends(a) as [readonly [number, number], readonly [number, number]], [b1, b2] = ends(b) as [readonly [number, number], readonly [number, number]];
  if (side(a1, b) * side(a2, b) < 0 && side(b1, a) * side(b2, a) < 0) return true;
  return Math.min(from(a1, b), from(a2, b), from(b1, a), from(b2, a)) < a.roundM + b.roundM + APART_M;
}

export function createFloor(host: AreaHost) {
  /** The open floor at a spot, near the height `fromY`. Null: rock, a wall, something that stands there, or a drop. */
  const open = (x: number, z: number, fromY: number): number | null => {
    const walk = host.walk(), y = walk.floorAt(x, z, fromY);
    return y === null || Math.abs(y - fromY) > LEVEL_M || walk.blocked(x, z, y, LOW_M) ? null : y;
  };
  /**
   * The same where a thing may lie. Past the bend is the other scene, where it would be out of sight; the player may stand
   * a little past it, and what lies at their feet is seen.
   */
  const at = (x: number, z: number, fromY: number) => {
    const { x: feet } = host.player;
    const past = host.place() === 'smithy' ? x > Math.max(SITE.bendX, feet) : x < Math.min(SITE.bendX, feet);
    return past ? null : open(x, z, fromY);
  };
  /** How a thing this long lies there: as it was meant to, or turned until there is floor under all of it. Null: it does not fit. */
  const lie = (lengthM: number, { x, z, yaw }: Lies, fromY: number): Pose | null => {
    const y = at(x, z, fromY);
    if (y === null) return null;
    // `at` leaves room round a spot, so the ends need not be asked about themselves.
    const half = Math.max(0, lengthM / 2 - CELL_M), n = Math.ceil(half / CELL_M);
    const turn = TURNS.find((by) => Array.from({ length: 2 * n }, (_, i) => ((i < n ? i - n : i - n + 1) / n) * half)
      .every((along) => at(x + Math.cos(yaw + by) * along, z - Math.sin(yaw + by) * along, y) !== null));
    return turn === undefined ? null : { x, y, z, yaw: yaw + turn };
  };
  /** Nothing stands between the feet and a spot: what is laid down does not go through a wall. */
  const clear = ({ x, y, z }: Readonly<{ x: number; y: number; z: number }>, to: Readonly<{ x: number; z: number }>): boolean => {
    const n = Math.ceil(Math.hypot(to.x - x, to.z - z) / (CELL_M / 2));
    return Array.from({ length: n }, (_, i) => (i + 1) / n).every((t) => open(x + (to.x - x) * t, z + (to.z - z) * t, y) !== null);
  };
  return {
    open,
    clear,
    lie,
    /** The spot nearest to the one wanted that the player can walk to from here, and where a thing this long fits. At the feet when there is none. */
    nearest(lengthM: number, wanted: Lies): Pose {
      const { x, y, z } = host.player;
      const off = (one: { x: number; z: number }) => Math.hypot(one.x - wanted.x, one.z - wanted.z);
      const farM = Math.hypot(wanted.x - x, wanted.z - z) + 1;
      const cells = [{ x, y, z }], seen = new Set(['0,0']);
      for (const cell of cells) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = { x: cell.x + dx * CELL_M, z: cell.z + dz * CELL_M };
        const key = `${Math.round((next.x - x) / CELL_M)},${Math.round((next.z - z) / CELL_M)}`;
        if (seen.has(key) || Math.hypot(next.x - x, next.z - z) > farM) continue;
        seen.add(key);
        const floorY = at(next.x, next.z, cell.y);
        if (floorY !== null) cells.push({ ...next, y: floorY });
      }
      cells.sort((a, b) => off(a) - off(b));
      if (off(cells[0]!) < CELL_M) cells.unshift({ ...wanted, y: cells[0]!.y });
      for (const cell of cells) {
        const pose = lie(lengthM, { ...cell, yaw: wanted.yaw }, cell.y);
        if (pose) return pose;
      }
      return { x, y, z, yaw: wanted.yaw };
    },
  };
}
export type Floor = ReturnType<typeof createFloor>;
