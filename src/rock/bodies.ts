/**
 * What has come loose (docs/03 §2.3): blocks that fall, tip, slide and settle, and heaps of rubble. A block at rest
 * stands still for good, unless what it lies on is taken away. No physics library: a body meets the rock at its corners.
 */
import type { RockBody, Vec3 } from '../contracts/rock';
import { STUFF } from '../contracts/stuff';
import { kgOf, massOf, sumKg, type Block, type RockMass } from './mass';
import { contains, cornersOf, middleOf, rayInto, reach, type Face, type Solid } from './solid';
import { add, clamp, cross, distance, dot, inverse, length, scale, spun, sub, turned, unit, type Quat } from './vec';

const G = 9.81;
const STEPS = 5;
/** A body still moving after this long is laid where it is (s). */
const LONGEST_S = 6;
/** Heaps this close run into one (m). */
const HEAP_M = 0.5;
/** Rise of a heap's side for each metre along. */
const HEAP_SLOPE = 0.5;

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
  const radiusM = Math.cbrt((3 * volume) / (Math.PI * HEAP_SLOPE));
  return { radiusM, heightM: radiusM * HEAP_SLOPE };
};
/** No point of a block is further than this from its centre. */
const sizeOf = ({ solid }: Block) => length(sub(solid.max, solid.min)) * 0.65;
const boundsOf = (body: Body): [Vec3, Vec3] => {
  const { block } = body;
  const r = block ? length(sub(block.solid.max, block.solid.min)) / 2 + 0.05 : heapShape(body.kg).radiusM;
  return [add(body.at, [1, 1, 1], -r), add(body.at, [1, 1, 1], r)];
};
const moving = (block: Block | null, id: number, kg: Record<string, number>, at: Vec3): Body => ({
  id, block, kg, at, turn: [0, 0, 0, 1], speed: [0, 0, 0], spin: [0, 0, 0], resting: true, quietTicks: 0, ageS: 0, out: null, landed: true, beatenJ: 0,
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
  /** One tick. Gives each body that struck something, with its speed. */
  step(dt: number): { body: Body; speedMps: number }[];
  /** Height of the first floor under a point: rock, or a block at rest. */
  floorUnder(p: Vec3): number;
}

export function createBodies(mass: RockMass, saved: Iterable<Body> = []): Bodies {
  const all = new Map<number, Body>();
  /** The standing blocks round a moving body, kept until it has moved on or the rock has changed. */
  const round = new WeakMap<Body, { at: Vec3; version: number; blocks: Block[] }>();
  const aroundOf = (body: Body): Block[] => {
    const was = round.get(body);
    if (was && was.version === mass.version() && distance(was.at, body.at) < 0.15) return was.blocks;
    const [min, max] = boundsOf(body);
    const blocks = mass.near(add(min, [1, 1, 1], -0.2), add(max, [1, 1, 1], 0.2));
    round.set(body, { at: body.at, version: mass.version(), blocks });
    return blocks;
  };
  for (const body of saved) all.set(body.id, body);

  /** The end of the world: level ground outside the hill and under the trial. */
  const groundY = (p: Vec3): number => (mass.hill.masses.some((one) => one.bounds.every(({ n, d, outside: end }) => !end || dot(n, p) < d + 0.02)) ? -Infinity : 0);

  const inRock = (p: Vec3, around: readonly Block[]): { n: Vec3; depth: number } | null => {
    for (const block of around) {
      const { solid } = block;
      if (p[0] < solid.min[0] || p[0] > solid.max[0] || p[1] < solid.min[1] || p[1] > solid.max[1] || p[2] < solid.min[2] || p[2] > solid.max[2]) continue;
      if (!contains(solid, p)) continue;
      const { bare } = mass.touch(block);
      return shallowest(solid.faces, p, (i) => bare[i]! > 1e-4);
    }
    return null;
  };
  const shallowest = (faces: readonly Face[], p: Vec3, may: (i: number) => boolean): { n: Vec3; depth: number } => {
    let best: { n: Vec3; depth: number } | null = null;
    faces.forEach(({ n, loop }, i) => {
      const depth = dot(n, loop[0]!) - dot(n, p);
      if ((!best || depth < best.depth) && may(i)) best = { n, depth };
    });
    return best ?? { n: [0, 1, 0], depth: 0.05 };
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
        if (body.block) Object.assign(body, { resting: false, quietTicks: 0, ageS: 0 });
        else body.at = [body.at[0], api.floorUnder(add(body.at, [0, 0.05, 0])), body.at[2]];
      }
    },
    floorUnder(p) {
      let y = p[1];
      // Down through the open air a hand at a time, then to the very face.
      while (y > p[1] - 30 && mass.isOpen([p[0], y - 0.1, p[2]])) y -= 0.1;
      let top = Math.max(-Infinity, groundY([p[0], y - 0.05, p[2]]));
      const down: Vec3 = [0, -1, 0], from: Vec3 = [p[0], y + 0.05, p[2]];
      for (const { solid } of mass.near([p[0], y - 0.4, p[2]], [p[0], y + 0.1, p[2]])) {
        const t = rayInto(solid, from, down);
        if (t !== null && t < 0.45) top = Math.max(top, from[1] - t);
      }
      return Number.isFinite(top) ? Math.min(top, p[1] + 0.05) : y;
    },
    step(dt) {
      const struck: { body: Body; speedMps: number }[] = [];
      const lying = [...all.values()].flatMap((other) => (other.block ? [{ other, size: sizeOf(other.block) }] : []));
      for (const body of all.values()) {
        const { block } = body;
        if (!block || body.resting) continue;
        body.ageS += dt;
        const h = dt / STEPS, kg = massOf(block);
        if (body.out) {
          const pull = Math.max(0, -body.out.dir[1]) * G + 0.8;
          body.speed = add(body.speed, body.out.dir, pull * dt);
          const go = Math.min(body.out.left, length(body.speed) * dt);
          body.at = add(body.at, body.out.dir, go);
          body.out.left -= go;
          if (body.out.left <= 1e-6) body.out = null;
          continue;
        }
        const { solid } = block;
        const points = [...cornersOf(solid), ...solid.faces.map((face) => middleOf(face.loop))].map((p) => sub(p, solid.centre));
        const size = sizeOf(block) + 0.1;
        const around = aroundOf(body).filter(({ solid: { min, max } }) => [0, 1, 2].every((i) => min[i]! < body.at[i]! + size && max[i]! > body.at[i]! - size));
        const others = lying.filter((one) => one.other !== body && all.has(one.other.id) && distance(one.other.at, body.at) < size + one.size);
        const spread = sub(solid.max, solid.min);
        const inertia = (kg * dot(spread, spread)) / 18;
        let hit = 0;
        for (let s = 0; s < STEPS; s++) {
          body.speed = add(body.speed, [0, -G * h, 0]);
          let raise: Vec3 = [0, 0, 0];
          for (const point of points) {
            const arm = turned(body.turn, point), p = add(body.at, arm);
            let wall = inRock(p, around);
            const floor = groundY(p);
            if (!wall && p[1] < floor) wall = { n: [0, 1, 0], depth: floor - p[1] };
            if (!wall) for (const { other, size: r } of others) {
              const dx = p[0] - other.at[0], dy = p[1] - other.at[1], dz = p[2] - other.at[2];
              if (dx * dx + dy * dy + dz * dz > r * r) continue;
              const q = local(other, p);
              if (!contains(other.block!.solid, q)) continue;
              const inside = shallowest(other.block!.solid.faces, q, () => true);
              wall = { n: turned(other.turn, inside.n), depth: inside.depth };
              break;
            }
            if (!wall) continue;
            const { n } = wall;
            const v = add(body.speed, cross(body.spin, arm));
            const vn = dot(v, n);
            if (vn < 0) {
              hit = Math.max(hit, -vn);
              const push = (dir: Vec3, most: number, want: number) => {
                const lever = cross(arm, dir);
                const j = Math.min(most, want / (1 / kg + dot(lever, lever) / inertia));
                body.speed = add(body.speed, dir, j / kg);
                body.spin = add(body.spin, cross(arm, dir), j / inertia);
                return j;
              };
              const j = push(n, Infinity, -vn);
              const along = add(v, n, -vn), slip = length(along);
              if (slip > 1e-4) push(scale(along, -1 / slip), 0.6 * j, slip);
            }
            // Out of the rock, but gently, so that nothing is thrown.
            const out = scale(n, Math.min(0.012, Math.max(0, wall.depth - 0.002)) * 0.6);
            for (let i = 0; i < 3; i++) if (Math.abs(out[i]!) > Math.abs(raise[i]!)) raise = raise.map((v, k) => (k === i ? out[i]! : v)) as unknown as Vec3;
          }
          body.at = add(add(body.at, body.speed, h), raise);
          body.turn = spun(body.turn, body.spin, h);
          body.spin = scale(body.spin, 0.985);
        }
        if (hit > 0.3 && !body.landed) {
          body.landed = true;
          struck.push({ body, speedMps: hit });
        }
        body.quietTicks = length(body.speed) < 0.12 && length(body.spin) < 0.35 ? body.quietTicks + 1 : 0;
        if (body.quietTicks < 5 && body.ageS < LONGEST_S) continue;
        Object.assign(body, { resting: true, speed: [0, 0, 0], spin: [0, 0, 0] });
        if (!body.landed) {
          body.landed = true;
          struck.push({ body, speedMps: 0 });
        }
      }
      return struck;
    },
  };
  return api;
}

export const reportBody = (body: Body): Omit<RockBody, 'mesh'> => ({
  id: body.id, kind: body.block ? 'block' : 'heap', massKg: kgOfBody(body), kg: body.kg, position: body.at, rotation: body.turn, resting: body.resting,
});
export const heapHeightAt = (body: Body, x: number, z: number): number => {
  const { radiusM, heightM } = heapShape(body.kg);
  return clamp(heightM - Math.hypot(x - body.at[0], z - body.at[2]) * HEAP_SLOPE, 0, Math.max(0, heightM)) * Number(radiusM > 0);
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
