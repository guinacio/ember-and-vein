/**
 * What a rock core promises whoever uses it (`contracts/rock.ts`), whatever it is made of. The rock's own physics is in
 * `tests/rock-*.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { BODY } from '../../src/contracts/place';
import { PLANES, ROCK, type CreateRockCore, type RockChunk, type RockCommand, type RockCore, type RockEvent, type Vec3 } from '../../src/contracts/rock';
import { SITE } from '../../src/contracts/site';
import type { ToolEdge } from '../../src/contracts/tool';
import { chunkId, rockWalk } from '../../src/core/rockWalk';

export const PICK: ToolEdge = { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 };
const HILL = { scene: 'hill', drillGain: 1 } as const;
const { bog, adit } = SITE;
const MID_BOG: Vec3 = [(bog.minX + bog.maxX) / 2, 0, (bog.minZ + bog.maxZ) / 2];

/** Everything near the player so far, as the client keeps it. */
export function chunksOf(core: RockCore, into = new Map<number, RockChunk>()): Map<number, RockChunk> {
  const { chunks, opens, dropped } = core.snapshot();
  for (const key of dropped) into.delete(chunkId(...key));
  for (const chunk of chunks) into.set(chunkId(...chunk.key), chunk);
  for (const { key, open } of opens) into.set(chunkId(...key), { ...into.get(chunkId(...key))!, open });
  return into;
}
const player = (at: Vec3): RockCommand => ({ type: 'player', at, heightM: BODY.standingM, lampLit: true });
const blow = (at: Vec3, dir: Vec3 = [0, -1, 0], energyJ = 90): RockCommand => ({ type: 'blow', at, dir, energyJ, edge: PICK });

/** Digs down in the middle of the bog until something is loose; gives all that was heard. */
function digBog(core: RockCore, most = 60): RockEvent[] {
  const heard: RockEvent[] = [];
  core.handle(player([MID_BOG[0], 0, MID_BOG[2] - 0.8]));
  for (let i = 0; i < most && !heard.some((event) => event.type === 'freed' || event.type === 'chipped' && Object.keys(event.kg).length > 0); i++) {
    core.handle(blow(MID_BOG), i + 1);
    for (let t = 0; t < 10; t++) core.step();
    heard.push(...core.events());
  }
  return heard;
}

export function rockRules(name: string, create: CreateRockCore): void {
  describe(`${name}: what every rock promises`, () => {
    it('says hello with its layers, and a mouth and a bend that lie in the adit', () => {
      const { layers, mouth, bend } = create(HILL).hello();
      expect(new Set(layers).size).toBe(layers.length);
      expect(layers.length).toBeGreaterThan(0);
      expect(Math.hypot(mouth.x - adit.line[0][0], mouth.z - adit.line[0][1])).toBeLessThan(1.5);
      expect(bend.x).toBeCloseTo(SITE.bendX, 6);
    });

    it('sends chunks whose parts agree with each other', () => {
      const core = create(HILL);
      core.handle(player([15, 0, 5.2]));
      const chunks = [...chunksOf(core).values()];
      expect(chunks.length).toBeGreaterThan(0);
      const { layers } = core.hello();
      for (const chunk of chunks) {
        const vertices = chunk.positions.length / 3;
        for (const three of [chunk.normals, chunk.rest]) expect(three.length).toBe(vertices * 3);
        for (const one of [chunk.outline, chunk.gapes]) expect(one.length).toBe(vertices);
        expect(chunk.castsFrom).toBeLessThanOrEqual(chunk.seen);
        expect(chunk.seen).toBeLessThanOrEqual(chunk.planes.length);
        expect(chunk.ground.length).toBe(vertices * 4);
        expect(chunk.planes.length).toBe(vertices / 3);
        expect(chunk.blocks.length).toBe(vertices / 3);
        expect(chunk.open.length).toBe(ROCK.openCells ** 3 / 8);
        for (let v = 0; v < vertices; v++) {
          if (chunk.ground[v * 4]! >= layers.length) throw new Error(`Layer ${chunk.ground[v * 4]} does not exist`);
          for (let axis = 0; axis < 3; axis++) {
            const true1 = chunk.rest[v * 3 + axis]!, off = Math.abs(chunk.positions[v * 3 + axis]! - true1);
            if (off > ROCK.reliefM) throw new Error(`Chunk ${chunk.key.join()} has a vertex drawn ${off} m from its place`);
            // The triangle's middle lies in the chunk.
            const t = v - (v % 3), inside = (chunk.rest[t * 3 + axis]! + chunk.rest[t * 3 + 3 + axis]! + chunk.rest[t * 3 + 6 + axis]!) / 3 - chunk.key[axis]! * ROCK.chunkM;
            if (inside < -0.01 || inside > ROCK.chunkM + 0.01) throw new Error(`Chunk ${chunk.key.join()} has a triangle of another`);
          }
        }
        expect(chunk.planes.every((plane) => plane < PLANES.length)).toBe(true);
      }
      expect(chunksOf(core, new Map()).size, 'a chunk that has not changed is not sent again').toBe(0);
    });

    it('gives no faces where the old lining stands before the rock', () => {
      const core = create(HILL);
      core.handle(player([12, 0, 7]));
      for (const { positions } of chunksOf(core).values()) {
        for (let t = 0; t < positions.length; t += 9) {
          const [x, y, z] = [0, 1, 2].map((axis) => (positions[t + axis]! + positions[t + 3 + axis]! + positions[t + 6 + axis]!) / 3) as [number, number, number];
          if (x < adit.line[0][0] || x > adit.linedToX - 0.3 || y > adit.heightM + 0.5) continue;
          throw new Error(`A face at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
        }
      }
    });

    it('lets a person walk the old adit from the mouth to the face, and no further', () => {
      const core = create(HILL);
      const chunks = new Map<number, RockChunk>();
      const walk = rockWalk(() => chunks);
      let y = 0;
      for (let i = 1; i < adit.line.length; i++) {
        const [ax, az] = adit.line[i - 1]!, [bx, bz] = adit.line[i]!;
        // The last steps before the face are the rock's own affair.
        const until = i === adit.line.length - 1 ? 0.85 : 1;
        for (let t = i === 1 ? 0.2 : 0; t <= until; t += 0.05) {
          const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
          core.handle(player([x, y, z]));
          chunksOf(core, chunks);
          const floor = walk.floorAt(x, z, y);
          expect(floor, `floor at ${x.toFixed(1)}, ${z.toFixed(1)}`).not.toBeNull();
          y = floor!;
          expect(walk.blocked(x, z, y, BODY.standingM), `room at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
        }
      }
      const [endX, endZ] = adit.line[adit.line.length - 1]!;
      expect(walk.blocked(endX + 1.5, endZ, y, BODY.standingM)).toBe(true);
    });

    it('leaves room to stand at the edge of the bog, level with the yard', () => {
      const core = create(HILL);
      core.handle(player([MID_BOG[0], 0, bog.minZ]));
      const chunks = chunksOf(core);
      const walk = rockWalk(() => chunks);
      for (const [x, z] of [[MID_BOG[0], bog.minZ + 0.05], [bog.minX + 0.05, MID_BOG[2]], [bog.maxX - 0.05, MID_BOG[2]]] as const) {
        expect(walk.floorAt(x, z, 0), `${x}, ${z}`).toBeCloseTo(0, 1);
        expect(walk.blocked(x, z, 0, BODY.standingM), `${x}, ${z}`).toBe(false);
      }
    });

    it('answers a command with its number, counts it, and refuses in words', () => {
      const core = create(HILL);
      core.snapshot();
      core.handle(blow([5.5, 2, 5], [0, 1, 0]), 7);
      expect(core.snapshot().handled).toBe(1);
      const [refused] = core.events();
      expect(refused).toMatchObject({ type: 'refused', seq: 7 });
      expect((refused as { why: string }).why).toMatch(/^[A-Z].*\.$/);
      expect(core.events(), 'an event is given once').toEqual([]);
    });

    it('gives up rock for work, and never more than was asked or than there is', () => {
      const core = create(HILL);
      const heard = digBog(core);
      expect(heard.some((event) => event.type === 'chipped' && event.seq !== undefined)).toBe(true);
      const { bodies } = core.snapshot();
      expect(bodies.length).toBeGreaterThan(0);
      const body = bodies.find((one) => one.kind === 'heap')!;
      const total = (kg: Readonly<Record<string, number>>) => Object.values(kg).reduce((a, b) => a + b, 0);
      expect(total(body.kg)).toBeCloseTo(body.massKg, 6);
      core.handle({ type: 'take', body: body.id, maxKg: body.massKg / 3 }, 500);
      const taken = core.events().find((event) => event.type === 'taken')!;
      expect(taken).toMatchObject({ body: body.id, seq: 500 });
      expect(total((taken as { kg: Record<string, number> }).kg)).toBeCloseTo(body.massKg / 3, 6);
      expect(core.snapshot().bodies.find((one) => one.id === body.id)!.massKg).toBeCloseTo(body.massKg * 2 / 3, 6);
      core.handle({ type: 'take', body: body.id, maxKg: 1000 }, 501);
      core.events();
      core.handle({ type: 'take', body: body.id, maxKg: 1000 }, 502);
      expect(core.events(), 'nothing is taken twice').toMatchObject([{ type: 'refused', seq: 502 }]);
    });

    it('is the same hill for the same commands at the same ticks', () => {
      const run = () => {
        const core = create(HILL);
        return { heard: digBog(core), end: core.snapshot(), save: core.save() };
      };
      expect(run()).toEqual(run());
    });

    it('goes on from a save as if it had never stopped, through a structured clone', () => {
      const core = create(HILL);
      digBog(core);
      core.events();
      const saved = structuredClone(core.save());
      const again = create(HILL, saved);
      const go = (one: RockCore) => {
        one.handle(player(MID_BOG));
        one.handle(blow([MID_BOG[0] + 0.5, 0, MID_BOG[2]]), 1);
        for (let t = 0; t < 40; t++) one.step();
        const { bodies, holes, props, tick } = one.snapshot();
        return { events: one.events(), bodies: bodies.map(({ mesh: _mesh, ...body }) => body), holes, props, tick };
      };
      expect(go(again)).toEqual(go(core));
      expect(core.save()).toEqual(again.save());
    });

    it('throws on a save that is not its own', () => {
      expect(() => create(HILL, { version: 99, data: null })).toThrow();
    });

    it('has one loose limestone block for the wedge trial, and no hill', () => {
      const { bodies, chunks } = create({ scene: 'block', drillGain: 1 }).snapshot();
      expect(chunks.filter((chunk) => chunk.positions.length > 0)).toEqual([]);
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toMatchObject({ kind: 'block', resting: true });
      expect(Object.keys(bodies[0]!.kg)).toEqual(['limestone']);
    });
  });
}
