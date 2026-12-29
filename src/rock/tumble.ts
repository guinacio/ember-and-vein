/**
 * How a loose block moves (docs/03 §2.3): it slides out of its bed, falls, tips, slides and settles. No physics library:
 * a body meets what is round it at its corners and at the middles of its faces. This runs thousands of times in a tick
 * when a roof comes down, so it works in plain numbers and makes no vectors.
 */
import type { Vec3 } from '../contracts/rock';
import type { Body } from './bodies';
import type { Cell } from './cells';
import { massOf, type Block, type RockMass } from './mass';
import { cornersOf, middleOf, sidesOf, type Solid } from './solid';
import { add, distance, length, spun, sub, turned, type Quat } from './vec';

const G = 9.81;
const STEPS = 5;
const FRICTION = 0.6;
/** A point this near a face touches it (m). */
const TOUCHES_M = 0.012;
/** Bare enough to push a body out of the rock through that face (m²). */
const BARE_M2 = 1e-4;

/** No point of a block is further than this from its centre. */
export const sizeOf = ({ solid }: Block) => length(sub(solid.max, solid.min)) * 0.65;

/** Where a block meets others: its corners and the middles of its faces, about its centre, three numbers each. */
const points = new WeakMap<Solid, Float64Array>();
export function pointsOf(solid: Solid): Float64Array {
  let out = points.get(solid);
  if (!out) points.set(solid, (out = new Float64Array([...cornersOf(solid), ...solid.faces.map((face) => middleOf(face.loop))].flatMap((p) => sub(p, solid.centre)))));
  return out;
}

/** Something hard near a moving body: a standing block, or a loose one with its place and turn. */
interface Hard { solid: Solid; sides: Float64Array; block: Block | null; body: Body | null; r: number }

/** Where a loose block touches something, and the way that pushes it. */
export interface Touching { at: Vec3; n: Vec3 }
/** A loose block with its place and turn: a body, or where one was. */
export interface Lying { block: Block | null; at: Vec3; turn: Quat }
export const placesOf = ({ block, at, turn }: Lying): Vec3[] => {
  const from = pointsOf(block!.solid), out: Vec3[] = [];
  for (let i = 0; i < from.length; i += 3) out.push(add(at, turned(turn, [from[i]!, from[i + 1]!, from[i + 2]!])));
  return out;
};
const holds = (sides: Float64Array, x: number, y: number, z: number, slack = 0): boolean => {
  for (let i = 0; i < sides.length; i += 4) if (sides[i]! * x + sides[i + 1]! * y + sides[i + 2]! * z > sides[i + 3]! + slack) return false;
  return true;
};

export interface Tumble {
  /** One tick of a body that is not at rest, against the rock and the loose blocks given. Gives the speed it struck with. */
  move(body: Body, others: readonly Body[], dt: number): number;
  /** Where it touches the rock, the ground and the others as it lies now. */
  touching(body: Body, others: readonly Body[]): Touching[];
}

export function createTumble(mass: RockMass, groundY: (p: Vec3) => number, holdsAll: (at: Vec3, r: number) => boolean): Tumble {
  /** The cells round a moving body, kept until it has moved on. What stands in them is asked each tick. */
  const round = new WeakMap<Body, { at: Vec3; cells: readonly Cell[] }>();
  const cellsRound = (body: Body, size: number): readonly Cell[] => {
    const was = round.get(body);
    if (was && distance(was.at, body.at) < 0.15) return was.cells;
    const far = size + 0.15, cells = mass.cells.near(add(body.at, [1, 1, 1], -far), add(body.at, [1, 1, 1], far));
    round.set(body, { at: body.at, cells });
    return cells;
  };

  /** Points of the body as they stand: arm from its centre, then place. */
  let arms = new Float64Array(3 * 64), places = new Float64Array(3 * 64);
  /** The way out of whatever holds a point, and how deep in it is. Set by `within`. */
  let nx = 0, ny = 0, nz = 0, deep = 0;
  /** The face of a solid that a point inside it is nearest to, among those it can be pushed out through. */
  const within = (sides: Float64Array, solid: Solid, x: number, y: number, z: number, bare: readonly number[] | null): void => {
    deep = Infinity;
    for (let i = 0; i < sides.length; i += 4) {
      const depth = sides[i + 3]! - (sides[i]! * x + sides[i + 1]! * y + sides[i + 2]! * z);
      if (depth >= deep || (bare && bare[i >> 2]! <= BARE_M2)) continue;
      deep = depth;
      [nx, ny, nz] = solid.faces[i >> 2]!.n;
    }
    if (deep === Infinity) [nx, ny, nz, deep] = [0, 1, 0, 0.05];
  };
  /** The rock first, then what lies loose, as far as the body could reach it in a tick. */
  const hardNear = (body: Body, size: number, others: readonly Body[]): Hard[] => {
    const near: Hard[] = [], { at } = body;
    for (const cell of cellsRound(body, size)) for (const one of mass.blocks(cell)) {
      const { min, max } = one.solid;
      if (min[0] < at[0] + size && max[0] > at[0] - size && min[1] < at[1] + size && max[1] > at[1] - size && min[2] < at[2] + size && max[2] > at[2] - size) near.push({ solid: one.solid, sides: sidesOf(one.solid), block: one, body: null, r: 0 });
    }
    for (const other of others) {
      if (other === body || !other.block) continue;
      const r = sizeOf(other.block);
      if (distance(other.at, at) < size + r) near.push({ solid: other.block.solid, sides: sidesOf(other.block.solid), block: null, body: other, r });
    }
    return near;
  };

  return {
    touching(body, others) {
      const size = sizeOf(body.block!) + 0.1, near = hardNear(body, size, others), grounded = !holdsAll(body.at, size);
      const out: Touching[] = [];
      for (const p of placesOf(body)) {
        if (grounded && p[1] < groundY(p) + TOUCHES_M) {
          out.push({ at: p, n: [0, 1, 0] });
          continue;
        }
        for (const { solid, sides, block, body: other } of near) {
          const [x, y, z] = other ? add(turned([-other.turn[0], -other.turn[1], -other.turn[2], other.turn[3]], sub(p, other.at)), solid.centre) : p;
          if (!holds(sides, x, y, z, TOUCHES_M)) continue;
          const bare = block && mass.touch(block).bare;
          // On an edge it meets two faces: the one that carries it counts.
          let best: Vec3 | null = null;
          for (let i = 0; i < sides.length; i += 4) {
            if (bare && bare[i >> 2]! <= BARE_M2) continue;
            const depth = sides[i + 3]! - (sides[i]! * x + sides[i + 1]! * y + sides[i + 2]! * z), { n: flat } = solid.faces[i >> 2]!;
            if (depth > 2 * TOUCHES_M) continue;
            const n = other ? turned(other.turn, flat) : flat;
            if (!best || n[1] > best[1]) best = n;
          }
          if (best) out.push({ at: p, n: best });
          break;
        }
      }
      return out;
    },
    move(body, others, dt) {
      const block = body.block!, { solid } = block, at0 = body.at;
      const size = sizeOf(block) + 0.1, kg = massOf(block), h = dt / STEPS;
      const near = hardNear(body, size, others);
      const from = pointsOf(solid), count = from.length;
      if (arms.length < count) [arms, places] = [new Float64Array(count), new Float64Array(count)];
      const grounded = !holdsAll(at0, size);
      const ex = solid.max[0] - solid.min[0], ey = solid.max[1] - solid.min[1], ez = solid.max[2] - solid.min[2];
      const inertia = (kg * (ex * ex + ey * ey + ez * ez)) / 18;
      let [vx, vy, vz] = body.speed, [wx, wy, wz] = body.spin;
      let hit = 0;
      for (let s = 0; s < STEPS; s++) {
        vy += -G * h;
        const [ax, ay, az] = body.at, [q0, q1, q2, q3] = body.turn;
        let lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity;
        for (let i = 0; i < count; i += 3) {
          const x = from[i]!, y = from[i + 1]!, z = from[i + 2]!;
          const tx = (q1 * z - q2 * y) * 2, ty = (q2 * x - q0 * z) * 2, tz = (q0 * y - q1 * x) * 2;
          const rx = x + tx * q3 + (q1 * tz - q2 * ty), ry = y + ty * q3 + (q2 * tx - q0 * tz), rz = z + tz * q3 + (q0 * ty - q1 * tx);
          arms[i] = rx;
          arms[i + 1] = ry;
          arms[i + 2] = rz;
          const px = (places[i] = ax + rx), py = (places[i + 1] = ay + ry), pz = (places[i + 2] = az + rz);
          if (px < lx) lx = px;
          if (px > hx) hx = px;
          if (py < ly) ly = py;
          if (py > hy) hy = py;
          if (pz < lz) lz = pz;
          if (pz > hz) hz = pz;
        }
        // Only what the body's box meets can hold a point of it.
        const close = near.filter(({ solid: { min, max }, body: other, r }) => (other
          ? other.at[0] - r <= hx && other.at[0] + r >= lx && other.at[1] - r <= hy && other.at[1] + r >= ly && other.at[2] - r <= hz && other.at[2] + r >= lz
          : min[0] <= hx && max[0] >= lx && min[1] <= hy && max[1] >= ly && min[2] <= hz && max[2] >= lz));
        let ox = 0, oy = 0, oz = 0;
        for (let i = 0; i < count; i += 3) {
          const px = places[i]!, py = places[i + 1]!, pz = places[i + 2]!;
          let met = false, floored = false;
          for (const { solid: its, sides, block: standing, body: other, r } of close) {
            if (standing) {
              const { min, max } = its;
              if (px < min[0] || px > max[0] || py < min[1] || py > max[1] || pz < min[2] || pz > max[2] || !holds(sides, px, py, pz)) continue;
              within(sides, its, px, py, pz, mass.touch(standing).bare);
              met = true;
              break;
            }
            // The rock comes first, then the ground at the end of the world, then what lies loose.
            if (!floored) {
              floored = true;
              if (grounded && below(px, py, pz)) {
                met = true;
                break;
              }
            }
            const dx = px - other!.at[0], dy = py - other!.at[1], dz = pz - other!.at[2];
            if (dx * dx + dy * dy + dz * dz > r * r) continue;
            const [r0, r1, r2, r3] = [-other!.turn[0], -other!.turn[1], -other!.turn[2], other!.turn[3]];
            const tx = (r1 * dz - r2 * dy) * 2, ty = (r2 * dx - r0 * dz) * 2, tz = (r0 * dy - r1 * dx) * 2;
            const x = dx + tx * r3 + (r1 * tz - r2 * ty) + its.centre[0], y = dy + ty * r3 + (r2 * tx - r0 * tz) + its.centre[1], z = dz + tz * r3 + (r0 * ty - r1 * tx) + its.centre[2];
            if (!holds(sides, x, y, z)) continue;
            within(sides, its, x, y, z, null);
            const [a, b, c] = [nx, ny, nz];
            const ux = (-r1 * c + r2 * b) * 2, uy = (-r2 * a + r0 * c) * 2, uz = (-r0 * b + r1 * a) * 2;
            nx = a + ux * r3 + (-r1 * uz + r2 * uy);
            ny = b + uy * r3 + (-r2 * ux + r0 * uz);
            nz = c + uz * r3 + (-r0 * uy + r1 * ux);
            met = true;
            break;
          }
          if (!met && !floored && grounded) met = below(px, py, pz);
          if (!met) continue;
          const rx = arms[i]!, ry = arms[i + 1]!, rz = arms[i + 2]!;
          const cx = vx + (wy * rz - wz * ry), cy = vy + (wz * rx - wx * rz), cz = vz + (wx * ry - wy * rx);
          const vn = cx * nx + cy * ny + cz * nz;
          if (vn < 0) {
            hit = Math.max(hit, -vn);
            let kx = ry * nz - rz * ny, ky = rz * nx - rx * nz, kz = rx * ny - ry * nx;
            const j = -vn / (1 / kg + (kx * kx + ky * ky + kz * kz) / inertia);
            vx += nx * (j / kg);
            vy += ny * (j / kg);
            vz += nz * (j / kg);
            wx += kx * (j / inertia);
            wy += ky * (j / inertia);
            wz += kz * (j / inertia);
            let sx = cx - nx * vn, sy = cy - ny * vn, sz = cz - nz * vn;
            const slip = Math.sqrt(sx * sx + sy * sy + sz * sz);
            if (slip > 1e-4) {
              sx *= -1 / slip;
              sy *= -1 / slip;
              sz *= -1 / slip;
              kx = ry * sz - rz * sy;
              ky = rz * sx - rx * sz;
              kz = rx * sy - ry * sx;
              const f = Math.min(FRICTION * j, slip / (1 / kg + (kx * kx + ky * ky + kz * kz) / inertia));
              vx += sx * (f / kg);
              vy += sy * (f / kg);
              vz += sz * (f / kg);
              wx += kx * (f / inertia);
              wy += ky * (f / inertia);
              wz += kz * (f / inertia);
            }
          }
          // Out of the rock, but gently, so that nothing is thrown.
          const lift = Math.min(0.012, Math.max(0, deep - 0.002)) * 0.6;
          if (Math.abs(nx * lift) > Math.abs(ox)) ox = nx * lift;
          if (Math.abs(ny * lift) > Math.abs(oy)) oy = ny * lift;
          if (Math.abs(nz * lift) > Math.abs(oz)) oz = nz * lift;
        }
        body.at = [ax + vx * h + ox, ay + vy * h + oy, az + vz * h + oz];
        body.turn = spun(body.turn, [wx, wy, wz], h);
        wx *= 0.985;
        wy *= 0.985;
        wz *= 0.985;
      }
      body.speed = [vx, vy, vz];
      body.spin = [wx, wy, wz];
      return hit;
    },
  };

  function below(x: number, y: number, z: number): boolean {
    const floor = groundY([x, y, z]);
    if (y >= floor) return false;
    [nx, ny, nz, deep] = [0, 1, 0, floor - y];
    return true;
  }
}
