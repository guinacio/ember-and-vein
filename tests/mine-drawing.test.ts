/**
 * What the mine costs to draw, counted with three's own renderer (`countingGl.ts`): no shader made on the way in, and a
 * long drift within its budget.
 */
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { NewItem } from '../src/contracts/item';
import type { Vec3 } from '../src/contracts/rock';
import type { AreaHost } from '../src/core/areas/area';
import { countingPipeline } from './helpers/countingGl';
import { dugOut } from './helpers/dugOut';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });
const { game } = vi.hoisted(() => ({ game: {} as { pipeline: ReturnType<typeof countingPipeline>; host: AreaHost } }));
// The rig has no renderer. The mine's place makes its shaders with this one.
vi.mock('../src/core/minePlace', async (actual) => {
  const real = await actual<typeof import('../src/core/minePlace')>();
  return { ...real, createMinePlace: (...[host, ...rest]: Parameters<typeof real.createMinePlace>) => real.createMinePlace({ ...host, renderer: game.pipeline.renderer }, ...rest) };
});
vi.mock('../src/core/mine', async (actual) => {
  const real = await actual<typeof import('../src/core/mine')>();
  return { ...real, createMine: (...args: Parameters<typeof real.createMine>) => ((game.host = args[0]), real.createMine(...args)) };
});

let rig: JourneyRig;
beforeEach(() => void (game.pipeline = countingPipeline()));
afterEach(() => rig.close());
const open = (options?: Parameters<typeof openJourney>[0]) => void (rig = openJourney(options));
const info = () => game.pipeline.renderer.info;
/** One picture of where the player is. Gives its draw calls. */
const draw = () => {
  game.pipeline.render(game.host.scenes[game.host.place()], game.host.camera);
  return info().render.calls;
};
const newest = () => Math.max(...info().programs!.map((one) => (one as unknown as { id: number }).id));
const thing = (name: string) => rig.journey.items.all().find((item) => item.kind === 'thing' && item.thing === name)!;
const pick = () => rig.journey.items.all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
const lay = (item: NewItem) => {
  const done = rig.journey.items.add(item, 'gift');
  if (!done.ok) throw new Error(done.why);
};
/** A hole in the north wall of the drift near here, wherever the rock takes one, and a wedge in it. */
const wedgeAt = (nearX: number, y: number) => {
  const holes = () => rig.rock.near().holes;
  const rockAt = game.host.scenes.mine.getObjectByName('rock')!, before = holes().length;
  for (let n = 0; n < 12 && holes().length === before; n++) {
    const x = nearX + 0.06 * n;
    const wall = new THREE.Raycaster(new THREE.Vector3(x, y, 5.2), new THREE.Vector3(0, 0, -1)).intersectObject(rockAt, true)[0]!.point;
    for (let i = 0; i < 40 && !(holes()[before]?.depthM! > 0.12) && (i < 3 || holes()[before]); i++) {
      rig.rock.send({ type: 'drill', hole: holes()[before]?.id ?? null, at: [x, y, wall.z], dir: [0, 0, -1], energyJ: 150, turnRad: 0.4, edge, wet: true });
      rig.frame(2);
    }
  }
  rig.rock.send({ type: 'setWedge', hole: holes()[before]!.id, edge });
  rig.frame(2);
};
const edge = { hardnessHV: 650, toughness01: 0.8, radiusM: 0.0005, angleRad: 1.2, widthM: 0.03, massKg: 2 };

it('a long drift with all that a miner leaves in it is drawn in under 160 calls', async () => {
  // Driven 18 m on, with three side rooms, and seen from half way back along it.
  open({ saved: await dugOut([29, 0, 5.2], [[20, 0, 4.4], [38.2, 1.9, 6]], [[22, 0, 1.6], [24.4, 1.9, 4.4]], [[26, 0, 6], [28.4, 1.9, 8.8]], [[32, 0, 1.6], [34.4, 1.9, 4.4]]) });
  const { items } = rig.journey;
  Object.assign(rig.player, { yaw: Math.PI / 2, pitch: -0.1 });
  items.move(thing('lamp').id, { at: 'hands' });
  rig.frame(4);
  items.move(pick().id, { at: 'hands' });
  rig.frame(4);
  const calls: Record<string, number> = { 'lamp and pick': draw() };
  const on = (x: number, z: number) => ({ at: 'floor', place: 'mine', pose: { x, y: 0, z, yaw: 0.4 } }) as const;
  items.move(thing('sledge').id, on(27.6, 5));
  items.move(thing('pryBar').id, on(27, 5.5));
  lay({ kind: 'thing', thing: 'hammer', where: on(27.8, 5.6) });
  rig.frame(2);
  calls['three tools'] = draw();
  for (const [i, stuff] of ['limestone', 'hematite', 'limestone', 'hematite'].entries()) lay({ kind: 'heap', stuff, massKg: 22, where: on(24.6 + 0.6 * i, 4.9 + 0.2 * (i % 2)) });
  rig.frame(2);
  calls['four heaps'] = draw();
  const at: Vec3 = [28.4, 0, 7.5];
  rig.rock.send({ type: 'fire', at, woodKg: 25 });
  rig.frame(3);
  calls.fire = draw();
  for (const x of [26.9, 27.1]) wedgeAt(x, 1.4);
  rig.frame(2);
  calls['two wedges'] = draw();
  expect(rig.rock.near().holes.filter((hole) => hole.wedge)).toHaveLength(2);
  expect(rig.rock.near().fires).toHaveLength(1);
  expect(Math.max(...Object.values(calls)), JSON.stringify(calls)).toBeLessThan(160);
  expect(info().render.triangles).toBeLessThan(300_000);
});

it('wading through a heap makes no wall anew: only a blow that takes rock does', () => {
  open();
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [19, 5.2]] as const) rig.walkTo(x, z);
  rig.frame(4);
  const walls = () => new Set(game.host.scenes.mine.getObjectByName('rock')!.children[0]!.children.map((one) => (one as THREE.Mesh).geometry));
  const had = walls(), fresh = () => [...walls()].filter((one) => !had.has(one)).length;
  let opened = 0;
  rig.rock.subscribe({ changed: ({ opens }) => void (opened += opens.length) });
  rig.rock.send({ type: 'put', stuff: 'rubble', massKg: 120, at: [18.2, 0, 5.2] });
  rig.frame(4);
  for (const x of [17.6, 18.8, 17.6, 19]) rig.walkTo(x, 5.2);
  expect(opened, 'the ground did change').toBeGreaterThan(0);
  expect(fresh()).toBe(0);
  for (let n = 0; n < 8 && fresh() === 0; n++) {
    for (const y of [1.3, 1.5, 1.7]) rig.rock.send({ type: 'blow', at: [20.21 + 0.04 * n, y, 5.2], dir: [1, 0, 0], energyJ: 2500, edge });
    rig.frame(4);
  }
  expect(fresh()).toBeGreaterThan(0);
});

it('the way round the bend and all that comes after it needs no new shader', () => {
  open();
  rig.use(`item:${thing('lamp').id}`);
  rig.use(`item:${pick().id}`);
  draw();
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [11, 7], [12.6, 7]] as const) {
    rig.walkTo(x, z);
    draw();
  }
  const made = newest();
  const freshAt = (when: string) => expect(newest() - made, `made ${when}`).toBe(0);
  for (const [x, z] of [[13.4, 6.4], [14, 5.95], [15, 5.2], [19, 5.2]] as const) {
    rig.walkTo(x, z);
    draw();
    // The lamp hangs at the edge of the view: looking down brings its flame into it.
    Object.assign(rig.player, { pitch: -0.7 });
    rig.frame();
    draw();
    freshAt(`at ${x}`);
    Object.assign(rig.player, { pitch: 0 });
  }
  expect(rig.state().place).toBe('mine');
  const { items } = rig.journey;
  lay({ kind: 'thing', thing: 'hammer', where: { at: 'floor', place: 'mine', pose: { x: 18, y: 0, z: 5, yaw: 0 } } });
  lay({ kind: 'heap', stuff: 'hematite', massKg: 20, where: { at: 'floor', place: 'mine', pose: { x: 18.4, y: 0, z: 5.4, yaw: 0 } } });
  items.move(thing('pryBar').id, { at: 'belt', slot: 0 });
  rig.lookAt(18.2, 0, 5.2);
  draw();
  freshAt('for what lies on the floor');
  rig.rock.send({ type: 'setProp', prop: { id: 1, at: [17.4, 0, 5.2], yaw: 0, kind: 'set', heightM: 1.9, widthM: 1.4, thicknessM: 0.14, wood: 'larch', moisture01: 0.2, tight01: 0.5 } });
  rig.rock.send({ type: 'fire', at: [20.1, 0, 5.2], woodKg: 25 });
  wedgeAt(18.5, 1.3);
  for (const [x, y, z] of [[17.4, 1, 5.2], [20, 0.4, 5.2], [18.5, 1.3, 4.4]] as const) {
    rig.lookAt(x, y, z);
    rig.frame(2);
    draw();
    freshAt('for timber, a fire and a wedge');
  }
});
