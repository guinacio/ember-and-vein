/** The whole core through its contract: what the mine sees of it, what a save keeps, and what it costs (docs/07 §5). */
import { describe, expect, it } from 'vitest';
import { type RockChunk, type RockCommand, type RockCore, type RockEvent, type Vec3 } from '../src/contracts/rock';
import { BODY } from '../src/contracts/place';
import { chunkId, rockWalk } from '../src/core/rockWalk';
import { createRock } from '../src/rock/rockCore';
import { EDGES } from './helpers/rockBench';

const HILL = { scene: 'hill', drillGain: 8 } as const;
const AT_FACE: Vec3 = [19, 0, 5.2];
const stand = (core: RockCore, at: Vec3) => core.handle({ type: 'player', at, heightM: 1.75, lampLit: true });
const swing = (at: Vec3, dir: Vec3 = [1, 0, 0]): RockCommand => ({ type: 'blow', at, dir, energyJ: 90, edge: EDGES.steelPick });
const push = (at: Vec3): RockCommand => ({ type: 'pry', at, dir: [1, 0, 0], torqueNm: 300, edge: EDGES.bar });
/** A spread of places on the bare face. */
const place = (i: number): Vec3 => [20.2, 0.15 + 1.6 * ((i * 0.618) % 1), 4.5 + 1.4 * ((i * 0.414) % 1)];
const tick = (core: RockCore, n: number, heard: RockEvent[] = []) => {
  for (let t = 0; t < n; t++) core.step();
  heard.push(...core.events());
  return heard;
};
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
    const chunks = new Map<number, RockChunk>();
    const walk = rockWalk(() => chunks);
    const hear = () => {
      const { chunks: fresh, dropped } = core.snapshot();
      for (const key of dropped) chunks.delete(chunkId(...key));
      for (const chunk of fresh) chunks.set(chunkId(...chunk.key), chunk);
    };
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
    for (const chunk of core.snapshot().chunks) chunks.set(chunkId(...chunk.key), chunk);
    expect(walk.blocked(19.6, 5.2, 0, BODY.standingM)).toBe(false);
    stand(core, [17.5, 0, 5.2]);
    for (const chunk of core.snapshot().chunks) chunks.set(chunkId(...chunk.key), chunk);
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

describe('the budgets of docs/07 §5', () => {
  /** The middle of many, so that a busy machine does not decide it. */
  const typical = (ms: number[]) => [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)]!;
  const time = (work: () => void) => {
    const from = performance.now();
    work();
    return performance.now() - from;
  };
  it('a blow, a tap and a push answer within 5 ms, a chunk is rebuilt within 4 ms, and the roof is looked at within 5 ms', () => {
    const core = createRock(HILL);
    stand(core, AT_FACE);
    core.snapshot();
    const blows: number[] = [], taps: number[] = [], pushes: number[] = [], chunks: number[] = [], ticks: number[] = [];
    for (let i = 0; i < 240; i++) {
      blows.push(time(() => core.handle(swing(place(i)))));
      taps.push(time(() => core.handle({ type: 'tap', at: place(i), dir: [1, 0, 0] })));
      for (let p = 0; p < 10; p++) pushes.push(time(() => core.handle(push(place(i)))));
      ticks.push(time(() => core.step()));
      let count = 0;
      const ms = time(() => void (count = core.snapshot().chunks.length));
      if (count) chunks.push(ms / count);
      core.events();
    }
    const said = { blow: typical(blows), tap: typical(taps), push: typical(pushes), chunk: typical(chunks), tick: typical(ticks), slowestTick: Math.max(...ticks), slowestBlow: Math.max(...blows), chunksRebuilt: chunks.length };
    console.info('rock budgets (ms):', JSON.stringify(said, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
    expect(said.blow).toBeLessThan(5);
    expect(said.tap).toBeLessThan(5);
    expect(said.push).toBeLessThan(5);
    expect(said.chunk).toBeLessThan(4);
    expect(said.tick).toBeLessThan(5);
    expect(chunks.length).toBeGreaterThan(10);
  });

  it('the mine as the player walks in stays within its triangles', () => {
    const core = createRock(HILL);
    stand(core, AT_FACE);
    const { chunks } = core.snapshot();
    expect(chunks.reduce((sum, chunk) => sum + chunk.planes.length, 0)).toBeLessThan(150_000);
  });
});
