/** What lies loose (docs/03 §2.3): it lies on something, and what lay on it comes after it when it goes. */
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../src/contracts/rock';
import { ROCK } from '../src/contracts/rock';
import { kgOfBody, solidOfBody, type Body } from '../src/rock/bodies';
import { BARE_GROUND } from '../src/rock/hill';
import { rayInto } from '../src/rock/solid';
import { add } from '../src/rock/vec';
import { pry } from '../src/rock/work';
import { EDGES, openBench, type Bench } from './helpers/rockBench';
import { hillOf, NICHE, openRoom, shortDrift } from './helpers/rockRooms';

/** Blocks of the wedge trial laid one on the other, each at rest. */
function pile(count: number): { bench: Bench; bodies: Body[] } {
  const bench = openBench(BARE_GROUND);
  const block = bench.mass.blocks(bench.mass.cells.at(-1)!)[0]!, tall = block.solid.max[1] - block.solid.min[1];
  const bodies = Array.from({ length: count }, (_, i): Body => {
    const body = bench.bodies.loosen(block, [0, 1, 0], 0);
    Object.assign(body, { at: [0, -block.solid.min[1] + tall * i, 0], out: null, landed: true });
    return body;
  });
  for (let t = 0; t < 40; t++) bench.bodies.step(ROCK.dt);
  return { bench, bodies };
}
/** Empty space under a body: the least of many places over its plan, to the rock, the ground or another body. */
function gapUnder({ mass, bodies }: Bench, body: Body): number {
  const solid = solidOfBody(body), others = [...bodies.all.values()].filter((one) => one !== body && one.block).map(solidOfBody);
  let least = Infinity;
  for (let x = solid.min[0] + 0.01; x < solid.max[0]; x += 0.03) for (let z = solid.min[2] + 0.01; z < solid.max[2]; z += 0.03) {
    const up = rayInto(solid, [x, solid.min[1] - 0.1, z], [0, 1, 0]);
    if (up === null) continue;
    const from: Vec3 = [x, solid.min[1] - 0.1 + up + 0.02, z];
    let gap = Math.max(0, from[1] - 0.02 - bodies.floorUnder(add(from, [0, -0.02, 0])));
    for (const other of others) gap = Math.min(gap, rayInto(other, from, [0, -1, 0]) ?? Infinity);
    for (const { solid: rock } of mass.near([x, from[1] - 0.05, z], from)) if (rayInto(rock, from, [0, -1, 0]) !== null) gap = 0;
    least = Math.min(least, gap);
  }
  return least;
}

describe('a pile', () => {
  it('comes down after the block at its foot when that is levered out', () => {
    const { bench, bodies } = pile(5), [foot, ...rest] = bodies;
    expect(bodies.every((body) => body.resting)).toBe(true);
    const before = rest.map((body) => body.at[1]);
    for (let t = 0; t < 40; t++) {
      pry(bench, { type: 'pry', at: add(foot!.at, [-0.224, 0, 0]), dir: [1, 0, 0], torqueNm: 260, edge: EDGES.bar }, ROCK.dt);
      bench.bodies.step(ROCK.dt);
    }
    for (let t = 0; t < 200; t++) bench.bodies.step(ROCK.dt);
    expect(foot!.at[0]).toBeGreaterThan(0.4);
    expect(bodies.every((body) => body.resting)).toBe(true);
    rest.forEach((body, i) => expect(before[i]! - body.at[1], `block ${i + 1}`).toBeGreaterThan(0.2));
    for (const body of bodies) expect(gapUnder(bench, body)).toBeLessThan(0.05);
  });
  it('stays asleep when something beside it moves', () => {
    const { bench, bodies } = pile(3);
    const block = bodies[0]!.block!, beside = bench.bodies.loosen(block, [0, 1, 0], 0);
    Object.assign(beside, { at: [0.47, bodies[0]!.at[1], 0], out: null });
    for (let t = 0; t < 40; t++) bench.bodies.step(ROCK.dt);
    expect(beside.resting).toBe(true);
    for (let t = 0; t < 20; t++) {
      pry(bench, { type: 'pry', at: add(beside.at, [-0.224, 0, 0]), dir: [1, 0, 0], torqueNm: 260, edge: EDGES.bar }, ROCK.dt);
      bench.bodies.step(ROCK.dt);
      expect(bodies.every((body) => body.resting)).toBe(true);
    }
    expect(beside.at[0]).toBeGreaterThan(0.6);
  });
});

describe('after a big fall', () => {
  it('no slab hangs in the air', () => {
    const room = openRoom(hillOf('shale', [shortDrift(1, 2), NICHE]), [26, -1, 12]);
    room.bench.opened.push([29, 0.5, 12]);
    room.run(90);
    const slabs = [...room.bench.bodies.all.values()].filter((body) => body.block && body.resting);
    expect(slabs.length).toBeGreaterThan(40);
    const hung = slabs.filter((body) => gapUnder(room.bench, body) > 0.15).map((body) => [body.id, Math.round(kgOfBody(body)), gapUnder(room.bench, body).toFixed(2)]);
    expect(hung).toEqual([]);
  });
});
