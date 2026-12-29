/** The whole core through its contract: what the mine sees of it, what a save keeps, and what is sent (docs/07 §5). */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type RockChunk, type RockCommand, type RockCore, type RockEvent, type Vec3 } from '../src/contracts/rock';
import { BODY } from '../src/contracts/place';
import { rockWalk } from '../src/core/rockWalk';
import { LAYERS, THE_HILL } from '../src/rock/hill';
import { createRock, VERSION } from '../src/rock/rockCore';
import { EDGES, openBench } from './helpers/rockBench';
import { dugHill } from './helpers/rockRooms';
import { chunksOf } from './helpers/rockRules';
import { AT_FACE, HILL, place, push, stand, swing, tick } from './helpers/rockWork';

/** Works the face over until a good many blocks lie on the floor. */
const work = (core: RockCore, n = 150) => {
  stand(core, AT_FACE);
  const heard: RockEvent[] = [];
  for (let i = 0; i < n; i++) {
    core.handle(swing(place(i)), i);
    if (i % 3 === 0) for (let p = 0; p < 30; p++) core.handle(push(place(i)), i);
    tick(core, 2, heard);
  }
  return heard;
};

describe('a save', () => {
  it('is of this hill, cut as it is now: whoever cuts it another way raises the version', () => {
    const { mass } = openBench(), plain = (_: string, v: unknown) => (typeof v === 'number' ? Number(v.toFixed(6)) : v);
    // Some blocks of each part of it: how the beds are cut counts as much as the table.
    const cut = ([[[19, 0, 4], [23, 2, 6]], [[27, -1, 3], [31, 2, 7]], [[5, -1.2, 11], [6, 0, 12]]] as [Vec3, Vec3][]).flatMap(([min, max]) => mass.near(min, max).map(({ id, solid }) => [id, solid.volume, solid.centre]));
    const hill = createHash('sha256').update(JSON.stringify([LAYERS.map(({ id, bedM, jointM }) => [id, bedM, jointM]), THE_HILL, cut.sort((a, b) => (a[0] as number) - (b[0] as number))], plain)).digest('hex').slice(0, 16);
    expect({ version: VERSION, hill }, 'The hill is cut another way: raise VERSION in rockCore.ts and write the new hash here').toEqual({ version: 2, hill: '28dfad9b8f642487' });
  });

  it('keeps props, warnings, fires, air, holes and what is still falling, and all goes on as if it had never stopped', () => {
    const core = createRock(HILL);
    work(core, 60);
    core.handle({ type: 'knockProp', id: -2 });
    core.handle({ type: 'drill', hole: null, at: [18, 1, 4.4], dir: [0, 0, -1], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: false });
    core.handle({ type: 'fire', at: [19.8, 0, 5.2], woodKg: 40 });
    core.handle({ type: 'setProp', prop: { id: 7, at: [19, 0, 5.2], yaw: 0, kind: 'prop', heightM: 2, widthM: 0, thicknessM: 0.14, wood: 'larch', moisture01: 0.8, tight01: 0.8 } });
    tick(core, 45);
    core.snapshot();
    const again = createRock(HILL, structuredClone(core.save()));
    const go = (one: RockCore) => {
      stand(one, AT_FACE);
      const heard: RockEvent[] = [];
      for (let i = 0; i < 30; i++) {
        one.handle(swing(place(i + 7)), i);
        tick(one, 6, heard);
      }
      one.handle({ type: 'advance', hours: 3 });
      tick(one, 40, heard);
      const { bodies, holes, props, fires, dust, drips, air, needleYaw } = one.snapshot();
      return { heard, bodies: bodies.map(({ mesh: _mesh, ...body }) => body), holes, props, fires, dust, drips, air, needleYaw };
    };
    expect(go(again)).toEqual(go(core));
    expect(core.save()).toEqual(again.save());
  });

  it('gives the same chunks as the hill it was made from', () => {
    const core = createRock(HILL);
    work(core, 60);
    tick(core, 140);
    const again = createRock(HILL, structuredClone(core.save()));
    const all = (one: RockCore) => {
      // Far away and back: everything is told anew.
      stand(one, [200, 0, 200]);
      one.snapshot();
      stand(one, AT_FACE);
      return new Map(one.snapshot().chunks.map((chunk) => [chunk.key.join(), chunk]));
    };
    const a = all(core), b = all(again);
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    for (const [key, chunk] of a) {
      expect(Buffer.from(b.get(key)!.open).equals(Buffer.from(chunk.open)), key).toBe(true);
      expect(b.get(key)!.positions.length, key).toBe(chunk.positions.length);
    }
  });
});

describe('what is sent', () => {
  /** The other end of the line: it keeps what it was sent, and counts what it had already. */
  const receiver = (core: RockCore) => {
    const chunks = new Map<string, RockChunk>(), sums = { whole: 0, opens: 0, again: 0 };
    const looks = (chunk: RockChunk) => [chunk.positions, chunk.normals, chunk.rest, chunk.outline, chunk.gapes, chunk.ground, chunk.planes, chunk.blocks].map((part) => Buffer.from(part.buffer).toString('latin1')).join('|');
    return {
      chunks, sums, looks,
      hear() {
        const said = core.snapshot();
        for (const key of said.dropped) chunks.delete(key.join());
        for (const chunk of said.chunks) {
          const was = chunks.get(chunk.key.join());
          if (was && looks(was) === looks(chunk)) sums.again++;
          sums.whole++;
          chunks.set(chunk.key.join(), chunk);
        }
        for (const { key, open } of said.opens) {
          const was = chunks.get(key.join())!;
          if (Buffer.from(was.open).equals(Buffer.from(open))) sums.again++;
          sums.opens++;
          chunks.set(key.join(), { ...was, open });
        }
      },
    };
  };
  it('is a chunk whose rock looks another way, or its open space alone, and never what is there already', () => {
    // A room whose roof comes down in turns, with somebody at work beside it.
    const core = createRock(HILL, dugHill(AT_FACE, { min: [20.1, 0, 3.8], max: [23.5, 2, 6.6] })), far = receiver(core);
    far.hear();
    const { whole } = far.sums;
    for (let t = 0; t < 520; t++) {
      if (t % 10 === 0) core.handle(swing([20.2, 0.3 + 1.4 * ((t * 0.0618) % 1), 6.75], [0, 0, 1]), t);
      core.step();
      far.hear();
    }
    core.handle({ type: 'fire', at: [19.8, 0, 6.4], woodKg: 40 });
    core.handle({ type: 'advance', hours: 2 });
    far.hear();
    expect(far.sums.whole - whole).toBeGreaterThan(8);
    expect(far.sums.opens).toBeGreaterThan(10);
    expect(far.sums.again).toBe(0);
    // What was put together bit by bit is what somebody who comes anew is told.
    const anew = receiver(createRock(HILL, structuredClone(core.save())));
    anew.hear();
    expect([...far.chunks.keys()].sort()).toEqual([...anew.chunks.keys()].sort());
    for (const [key, chunk] of anew.chunks) expect(Buffer.from(far.chunks.get(key)!.open).equals(Buffer.from(chunk.open)), key).toBe(true);
  });
  it('is no rock at all while somebody wades through rubble', () => {
    const core = createRock(HILL), far = receiver(core);
    stand(core, [17.4, 0, 5.2]);
    for (let i = 0; i < 10; i++) core.handle({ type: 'put', stuff: 'rubble', massKg: 200, at: [18.4 + 0.12 * i, 0, 4.7 + 0.1 * (i % 9)] });
    far.hear();
    const { whole } = far.sums;
    for (let t = 0; t < 100; t++) {
      stand(core, [18.6 + 0.8 * Math.sin(t / 8), 0, 5.1]);
      core.step();
      far.hear();
    }
    expect(far.sums).toMatchObject({ whole, again: 0 });
    expect(far.sums.opens, 'but the ground under the feet').toBeGreaterThan(20);
  });
});

describe('what the player meets', () => {
  it('the light of the compass: the needle points north by the door and swings beside the black ore', () => {
    const core = createRock(HILL);
    stand(core, [9, 0, 7]);
    expect(core.snapshot().needleYaw).toBeCloseTo(0, 2);
    stand(core, [28, 0, 5.2]);
    expect(Math.abs(core.snapshot().needleYaw)).toBeGreaterThan(0.3);
  });

  it('a pit in the bog has steps out of it, and rubble shovelled back fills it', () => {
    const core = createRock(HILL);
    const chunks = new Map<number, RockChunk>(), hear = () => chunksOf(core, chunks);
    const walk = rockWalk(() => chunks);
    const x = 5.5, z = 11.8;
    stand(core, [x, 0, z - 1]);
    // Digs, and carries off what comes loose, until the ground is a good way down.
    for (let i = 0; i < 400; i++) {
      const [dx, dz] = [((i * 0.37) % 1) * 0.9 - 0.45, ((i * 0.61) % 1) * 0.9 - 0.45];
      hear();
      const y = walk.floorAt(x + dx, z + dz, 0) ?? -1.2;
      core.handle(swing([x + dx, y + 0.02, z + dz], [0, -1, 0]));
      tick(core, 1);
      for (const body of core.snapshot().bodies) core.handle({ type: 'take', body: body.id, maxKg: 1000 });
    }
    hear();
    const deep = walk.floorAt(x, z, 0)!;
    expect(deep).toBeLessThan(-0.6);
    // From the bottom outwards, no rise is higher than two steps: its beds are thinner than that.
    let y = deep, rise = 0;
    for (let s = 0; s < 1.4; s += 0.1) {
      const next = walk.floorAt(x, z - s, Math.min(0, y + 0.4)) ?? y;
      rise = Math.max(rise, next - y);
      y = next;
    }
    expect(y).toBeGreaterThan(-0.15);
    expect(rise).toBeLessThan(2 * BODY.stepM);
    for (let i = 0; i < 6; i++) core.handle({ type: 'put', stuff: 'rubble', massKg: 150, at: [x, 0, z] });
    hear();
    expect(walk.floorAt(x, z, 0)!).toBeGreaterThan(deep + 0.3);
  });

  it('nothing that comes to rest walls the player in where they stand', () => {
    const core = createRock(HILL);
    const chunks = new Map<number, RockChunk>();
    const walk = rockWalk(() => chunks);
    stand(core, [19.6, 0, 5.2]);
    for (let i = 0; i < 8; i++) core.handle({ type: 'put', stuff: 'rubble', massKg: 300, at: [19.6, 0, 5.2] });
    chunksOf(core, chunks);
    expect(walk.blocked(19.6, 5.2, 0, BODY.standingM)).toBe(false);
    stand(core, [17.5, 0, 5.2]);
    chunksOf(core, chunks);
    expect(walk.floorAt(19.6, 5.2, 0.5), 'the heap is ground again once they have stepped off it').toBeGreaterThan(0.2);
  });

  it('cannot dig behind the old lining', () => {
    const core = createRock(HILL);
    core.handle(swing([12, 1, 7.9], [0, 0, 1]));
    expect(core.events()).toMatchObject([{ type: 'refused' }]);
  });

  it('may tell any command that it cannot be done, always in a sentence', () => {
    const core = createRock(HILL);
    const edge = EDGES.steelWedge, prop = { id: 1, at: [16, 3, 5] as Vec3, yaw: 0, kind: 'prop' as const, heightM: 9, widthM: 0, thicknessM: 0.1, wood: 'oak', moisture01: 0, tight01: 1 };
    const nowhere: Vec3 = [5, 5, 5], commands: RockCommand[] = [
      swing(nowhere), push(nowhere), { type: 'tap', at: nowhere, dir: [0, -1, 0] }, { type: 'drill', hole: null, at: nowhere, dir: [0, -1, 0], energyJ: 40, turnRad: 1, edge, wet: false },
      { type: 'drill', hole: 99, at: nowhere, dir: [0, -1, 0], energyJ: 40, turnRad: 1, edge, wet: false }, { type: 'clearHole', hole: 99 }, { type: 'setWedge', hole: 99, edge },
      { type: 'tapWedge', hole: 99, energyJ: 20 }, { type: 'pullWedge', hole: 99 }, { type: 'setProp', prop }, { type: 'knockProp', id: 99 }, { type: 'fire', at: nowhere, woodKg: 50 }, { type: 'take', body: 99, maxKg: 25 },
    ];
    commands.forEach((command, i) => core.handle(command, i + 1));
    const heard = core.events();
    expect(heard.map((event) => event.seq)).toEqual(commands.map((_, i) => i + 1));
    for (const event of heard) {
      expect(event.type).toBe('refused');
      expect((event as { why: string }).why).toMatch(/^[A-Z].*\.$/);
    }
  });
});

it('a prop that is knocked out is told of once, as it was set, and by the command that did it', () => {
  const core = createRock(HILL);
  stand(core, AT_FACE);
  const old = core.snapshot().props.find(({ id }) => id === -2)!;
  core.handle({ type: 'knockProp', id: -2 }, 5);
  core.handle({ type: 'knockProp', id: -2 }, 6);
  const { load01: _, ...spec } = old;
  const said = core.events().filter(({ type }) => type === 'propOut' || type === 'refused');
  expect(said).toMatchObject([{ type: 'propOut', seq: 5 }, { type: 'refused', seq: 6 }]);
  expect((said[0] as { prop: unknown }).prop).toEqual(spec);
  expect(core.snapshot().props.some(({ id }) => id === -2)).toBe(false);
});
