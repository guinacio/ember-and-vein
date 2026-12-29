/**
 * What has come loose (docs/03 §2.3): blocks that fall, tip, slide and settle, and heaps of rubble. A block at rest
 * stands still for good, unless what it lies on is taken away. No physics library: a body meets the rock at its corners.
 */
import { ROCK, type RockBody, type Vec3 } from '../contracts/rock';
import { STUFF } from '../contracts/stuff';
import { kgOf, sumKg, type Block, type RockMass } from './mass';
import { contains, cornersOf, rayInto, reach, type Solid } from './solid';
import { balanced, carries } from './support';
import { createTumble, placesOf, sizeOf, type Lying } from './tumble';
import { add, clamp, distance, dot, inverse, length, scale, sub, turned, unit, type Quat } from './vec';

const G = 9.81;
/** A body still moving after this long is laid where it is (s). */
const LONGEST_S = 6;
/** A body that has moved this far lets go of what lay on it (m). */
const GONE_M = 0.03;
/** What only leans on a point is tipped off it with this (m/s). */
const TIPS_MPS = 0.35;
/** Heaps this close run into one (m). */
const HEAP_M = 0.5;

export interface Body {
  id: number;
  /** Null for a heap. */
  block: Block | null;
  kg: Record<string, number>;
  /** Of a block: its centre of mass. Of a heap: the middle of its foot. */
  at: Vec3;
  turn: Quat;
  speed: Vec3;
  spin: Vec3;
  resting: boolean;
  quietTicks: number;
  ageS: number;
  /** Sliding out of its bed: the way and how far still to go (m). */
  out: { dir: Vec3; left: number } | null;
  landed: boolean;
  /** Where it lay when what lies on it last knew. Null: it has not come to rest yet. */
  lay: { at: Vec3; turn: Quat } | null;
  /** Energy of the blows it has taken since it last broke (J). */
  beatenJ: number;
}

const local = (body: Body, p: Vec3): Vec3 => add(turned(inverse(body.turn), sub(p, body.at)), body.block!.solid.centre);
export const toWorld = (body: Body, p: Vec3): Vec3 => add(body.at, turned(body.turn, sub(p, body.block!.solid.centre)));
export const toBody = local;
export const kgOfBody = (body: Body) => sumKg(body.kg);
export const heapShape = (kg: Readonly<Record<string, number>>) => {
  let volume = 0;
  for (const [stuff, mass] of Object.entries(kg)) volume += mass / (STUFF[stuff]?.heapDensity ?? 1500);
  const radiusM = Math.cbrt((3 * volume) / (Math.PI * ROCK.heapSlope));
  return { radiusM, heightM: radiusM * ROCK.heapSlope };
};
const boundsOf = (body: Body): [Vec3, Vec3] => {
  const { block } = body;
  const r = block ? length(sub(block.solid.max, block.solid.min)) / 2 + 0.05 : heapShape(body.kg).radiusM;
  return [add(body.at, [1, 1, 1], -r), add(body.at, [1, 1, 1], r)];
};
const moving = (block: Block | null, id: number, kg: Record<string, number>, at: Vec3): Body => ({
  id, block, kg, at, turn: [0, 0, 0, 1], speed: [0, 0, 0], spin: [0, 0, 0], resting: true, quietTicks: 0, ageS: 0, out: null, landed: true, lay: null, beatenJ: 0,
});

export interface Bodies {
  all: Map<number, Body>;
  /** A block comes out of the rock along `dir`. */
  loosen(block: Block, dir: Vec3, speedMps: number): Body;
  /** A loose block is replaced by its two halves, side by side. */
  halve(body: Body, parts: readonly Block[]): Body[];
  /** Rubble lands under `at`, on the heap there if there is one. */
  pour(kg: Readonly<Record<string, number>>, at: Vec3): Body;
  /** The loose block at a point, or just past it. */
  blockAt(p: Vec3, dir: Vec3): Body | null;
  /** Something under or beside these places changed: what lay there may move again. */
  disturb(min: Vec3, max: Vec3): void;
  /** Everything that still moves comes to rest at once, the lowest first: hours have gone by. */
  settle(): void;
  /** One tick. Gives each body that struck something, with its speed. */
  step(dt: number): { body: Body; speedMps: number }[];
  /** Height of the first floor under a point: rock, or a block at rest. */
  floorUnder(p: Vec3): number;
}

export function createBodies(mass: RockMass, saved: Iterable<Body> = []): Bodies {
  const all = new Map<number, Body>();
  for (const body of saved) all.set(body.id, body);

  /** The end of the world: level ground outside the hill and under the trial. */
  const groundY = (p: Vec3): number => (mass.hill.masses.some((one) => one.bounds.every(({ n, d, outside: end }) => !end || dot(n, p) < d + 0.02)) ? -Infinity : 0);

  const inRock = (p: Vec3, around: readonly Block[]): boolean => {
    for (const block of around) {
      const { solid } = block;
      if (p[0] < solid.min[0] || p[0] > solid.max[0] || p[1] < solid.min[1] || p[1] > solid.max[1] || p[2] < solid.min[2] || p[2] > solid.max[2]) continue;
      if (contains(solid, p)) return true;
    }
    return false;
  };
  /** All of a body this far round a point is over the hill's own rock. */
  const holdsAll = (at: Vec3, r: number) => mass.hill.masses.some((one) => one.bounds.every(({ n, d, outside: end }) => !end || dot(n, at) + r < d));
  const tumble = createTumble(mass, groundY, holdsAll);

  const wake = (body: Body) => Object.assign(body, { resting: false, quietTicks: 0, ageS: 0 });
  /** What lay on a body moves now that it has gone, and lets go of what lies on it in turn. */
  const wakeOver = (gone: Lying) => {
    for (const body of all.values()) if (body.block && body.resting && carries(gone, body)) wake(body);
  };
  const rest = (body: Body) => Object.assign(body, { resting: true, speed: [0, 0, 0], spin: [0, 0, 0], out: null, lay: { at: body.at, turn: body.turn } });
  /** Straight down to the first thing under any of these points of it. */
  const drop = (body: Body, points: readonly Vec3[], others: readonly Body[]) => {
    const down: Vec3 = [0, -1, 0], size = sizeOf(body.block!);
    const under = others.filter((other) => other.block && other !== body && other.at[1] < body.at[1] + size + sizeOf(other.block) && Math.hypot(other.at[0] - body.at[0], other.at[2] - body.at[2]) < size + sizeOf(other.block));
    let fall = Infinity;
    for (const p of points) {
      fall = Math.min(fall, p[1] - api.floorUnder(p));
      for (const other of under) {
        const t = rayInto(other.block!.solid, local(other, p), turned(inverse(other.turn), down));
        if (t !== null) fall = Math.min(fall, t);
      }
    }
    if (Number.isFinite(fall) && fall > 0) body.at = add(body.at, down, fall);
  };
  /** One tick of a body against these others. True: it has come to rest, on something. */
  const move = (body: Body, others: readonly Body[], dt: number): { hit: number; rests: boolean } => {
    const hit = tumble.move(body, others, dt);
    if (body.lay && distance(body.at, body.lay.at) > GONE_M) {
      wakeOver({ ...body.lay, block: body.block });
      body.lay = { at: body.at, turn: body.turn };
    }
    body.quietTicks = length(body.speed) < 0.12 && length(body.spin) < 0.35 ? body.quietTicks + 1 : 0;
    const late = body.ageS >= LONGEST_S;
    if (body.quietTicks < 5 && !late) return { hit, rests: false };
    const on = tumble.touching(body, others);
    if (balanced(body.at, on)) return { hit, rests: true };
    // It hangs by a corner or leans on nothing: off that, and down.
    const from = on.reduce<Vec3>((sum, one) => add(sum, one.at, 1 / on.length), [0, 0, 0]);
    const off: Vec3 = on.length ? unit([body.at[0] - from[0], 0, body.at[2] - from[2]]) : [0, 0, 0];
    if (late) {
      body.at = add(body.at, off, GONE_M);
      const held = tumble.touching(body, others).map((one) => one.at);
      drop(body, placesOf(body).filter((p) => !held.some((at) => distance(at, p) < 1e-6)), others.filter((one) => one.resting));
      return { hit, rests: true };
    }
    body.speed = add(body.speed, off, TIPS_MPS);
    body.quietTicks = 0;
    return { hit, rests: false };
  };

  const api: Bodies = {
    all,
    loosen(block, dir, speedMps) {
      const body: Body = { ...moving(block, mass.newId(), kgOf(block.solid.volume, block.cell), block.solid.centre), resting: false, landed: false, speed: scale(dir, speedMps) };
      const [min, max] = reach(block.solid, dir);
      // It slides out between its neighbours before it can tip, unless something stands in the way.
      const corners = cornersOf(block.solid);
      let left = 0;
      const beside = new Set(mass.touch(block).contacts.map((one) => one.other));
      const around = mass.near(...boundsOf(body)).filter((one) => one !== block && !beside.has(one));
      while (left < max - min && !corners.some((p) => inRock(add(p, dir, left + 0.05), around))) left += 0.05;
      body.out = { dir, left };
      all.set(body.id, body);
      return body;
    },
    halve(body, parts) {
      all.delete(body.id);
      return parts.map((block) => {
        const at = toWorld(body, block.solid.centre);
        const away = unit(add(sub(at, body.at), [0, 0.2, 0]));
        const half: Body = { ...moving(block, mass.newId(), {}, at), turn: body.turn, resting: false, speed: scale(away, 0.35) };
        half.kg = kgOf(block.solid.volume, block.cell);
        all.set(half.id, half);
        return half;
      });
    },
    pour(kg, at) {
      const y = api.floorUnder(at);
      const foot: Vec3 = [at[0], y, at[2]];
      for (const heap of all.values()) {
        if (heap.block || Math.hypot(heap.at[0] - foot[0], heap.at[2] - foot[2]) > HEAP_M || Math.abs(heap.at[1] - y) > 0.4) continue;
        const sum = { ...heap.kg };
        for (const [stuff, mass] of Object.entries(kg)) sum[stuff] = (sum[stuff] ?? 0) + mass;
        heap.kg = sum;
        return heap;
      }
      const heap = moving(null, mass.newId(), { ...kg }, foot);
      all.set(heap.id, heap);
      return heap;
    },
    blockAt(p, dir) {
      for (const s of [0.02, 0.06, 0.12]) {
        const at = add(p, unit(dir), s);
        for (const body of all.values()) if (body.block && distance(body.at, at) < 1 && contains(body.block.solid, local(body, at))) return body;
      }
      return null;
    },
    disturb(min, max) {
      for (const body of all.values()) {
        const [lo, hi] = boundsOf(body);
        if ([0, 1, 2].some((i) => lo[i]! > max[i]! + 0.05 || hi[i]! < min[i]! - 0.05)) continue;
        if (body.block) wake(body);
        else body.at = [body.at[0], api.floorUnder(add(body.at, [0, 0.05, 0])), body.at[2]];
      }
    },
    floorUnder(p) {
      let y = p[1];
      // Down through the open air a hand at a time, then to the very face.
      while (y > p[1] - 30 && mass.isOpen([p[0], y - 0.1, p[2]])) y -= 0.1;
      let top = Math.max(-Infinity, groundY([p[0], y - 0.05, p[2]]));
      const down: Vec3 = [0, -1, 0], from: Vec3 = [p[0], y + 0.05, p[2]];
      const face = (farM: number) => {
        for (const { solid } of mass.near([p[0], y - farM, p[2]], [p[0], y + 0.1, p[2]])) {
          const t = rayInto(solid, from, down);
          if (t !== null && t < farM + 0.05) top = Math.max(top, from[1] - t);
        }
      };
      face(0.4);
      // Close to a wall the open air may count as rock: then the face is further down.
      if (!Number.isFinite(top)) face(30);
      return Number.isFinite(top) ? Math.min(top, p[1] + 0.05) : y;
    },
    step(dt) {
      const struck: { body: Body; speedMps: number }[] = [], here = [...all.values()];
      for (const body of here) {
        const { block } = body;
        if (!block || body.resting) continue;
        body.ageS += dt;
        if (body.out) {
          const pull = Math.max(0, -body.out.dir[1]) * G + 0.8;
          body.speed = add(body.speed, body.out.dir, pull * dt);
          const go = Math.min(body.out.left, length(body.speed) * dt);
          body.at = add(body.at, body.out.dir, go);
          body.out.left -= go;
          if (body.out.left <= 1e-6) body.out = null;
          continue;
        }
        const { hit, rests } = move(body, here, dt);
        if (!body.landed && (rests || hit > 0.3)) {
          body.landed = true;
          struck.push({ body, speedMps: hit > 0.3 ? hit : 0 });
        }
        if (rests) rest(body);
      }
      return struck;
    },
    settle() {
      const feet = new Map<Body, number>();
      const lowest = (body: Body): number => {
        let y = feet.get(body);
        if (y === undefined) feet.set(body, (y = Math.min(...placesOf(body).map((p) => p[1]))));
        return y;
      };
      // What is laid down may wake what lay on its old place, but only upwards: this ends.
      for (let left = 4 * all.size; left > 0; left--) {
        let next: { body: Body; y: number } | null = null;
        const lying: Body[] = [];
        for (const body of all.values()) if (body.block) {
          if (body.resting) lying.push(body);
          else {
            const y = lowest(body);
            if (!next || y < next.y || (y === next.y && body.id < next.body.id)) next = { body, y };
          }
        }
        if (!next) return;
        const { body } = next;
        feet.delete(body);
        Object.assign(body, { speed: [0, 0, 0], spin: [0, 0, 0], out: null, landed: true, quietTicks: 0, ageS: 0 });
        drop(body, placesOf(body), lying);
        if (!balanced(body.at, tumble.touching(body, lying))) while (!move(body, lying, ROCK.dt).rests) body.ageS += ROCK.dt;
        rest(body);
      }
      for (const body of all.values()) if (body.block && !body.resting) rest(body);
    },
  };
  return api;
}

export const reportBody = (body: Body): Omit<RockBody, 'mesh'> => ({
  id: body.id, kind: body.block ? 'block' : 'heap', massKg: kgOfBody(body), kg: body.kg, position: body.at, rotation: body.turn, resting: body.resting,
});
export const heapHeightAt = (body: Body, x: number, z: number): number => {
  const { radiusM, heightM } = heapShape(body.kg);
  return clamp(heightM - Math.hypot(x - body.at[0], z - body.at[2]) * ROCK.heapSlope, 0, Math.max(0, heightM)) * Number(radiusM > 0);
};
export const solidOfBody = (body: Body): Solid => {
  const { solid } = body.block!;
  const faces = solid.faces.map(({ plane, n, loop }) => ({ plane, n: turned(body.turn, n), loop: loop.map((p) => toWorld(body, p)) }));
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { loop } of faces) for (const p of loop) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i]!, p[i]!);
    max[i] = Math.max(max[i]!, p[i]!);
  }
  return { faces, volume: solid.volume, centre: body.at, min, max };
};
