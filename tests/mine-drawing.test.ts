/**
 * What the mine costs to draw, counted with three's own renderer (`countingGl.ts`): no shader made on the way in, and a
 * long drift within its budget.
 */
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewItem } from '../src/contracts/item';
import type { Vec3 } from '../src/contracts/rock';
import type { AreaHost } from '../src/core/areas/area';
import { SITE } from '../src/contracts/site';
import { PARTS, STUFF, THINGS } from '../src/contracts/stuff';
import { truly } from '../src/render/rock';
import { countingPipeline } from './helpers/countingGl';
import { dugOut } from './helpers/dugOut';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import * as workshop from './helpers/workshop';

vi.setConfig({ testTimeout: 60_000 });
const { game } = vi.hoisted(() => ({ game: {} as { pipeline: ReturnType<typeof countingPipeline>; host: AreaHost } }));
// The rig has no renderer. The places make their shaders with this one.
vi.mock('../src/core/shaders', async (actual) => {
  const real = await actual<typeof import('../src/core/shaders')>();
  return { makeShaders: (...[host, scene]: Parameters<typeof real.makeShaders>) => real.makeShaders({ ...host, renderer: game.pipeline.renderer }, scene) };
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
    const wall = new THREE.Raycaster(new THREE.Vector3(x, y, 5.2), new THREE.Vector3(0, 0, -1)).intersectObject(rockAt, true)[0]!, { z } = truly(wall)!.at;
    for (let i = 0; i < 40 && !(holes()[before]?.depthM! > 0.12) && (i < 3 || holes()[before]); i++) {
      rig.rock.send({ type: 'drill', hole: holes()[before]?.id ?? null, at: [x, y, z], dir: [0, 0, -1], energyJ: 150, turnRad: 0.4, edge, wet: true });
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
  // Sets across the drift, one behind the other and all within the picture, where no stone lies in the way of a post.
  const stood = () => rig.rock.near().props.filter(({ id }) => id > 0).length;
  for (let x = 25.8; x > 20.5 && stood() < 3; x -= 0.4) {
    if (rig.rock.near().props.some(({ at: [other] }) => Math.abs(other - x) < 1)) continue;
    rig.rock.send({ type: 'setProp', prop: { id: Math.round(x * 10), at: [x, 0, 5.2], yaw: Math.PI / 2, kind: 'set', heightM: 1.9, widthM: 1.5, thicknessM: 0.16, wood: 'larch', moisture01: 0.2, tight01: 0.8 } });
    rig.frame(3);
  }
  calls['three sets'] = draw();
  expect(stood()).toBe(3);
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

it('the first morning in the smithy and the yard needs no new shader: the lamp, the pick, and a look all round', () => {
  open();
  rig.frame(1, false);
  draw();
  const made = newest();
  const freshAt = (when: string) => expect(newest() - made, `made ${when}`).toBe(0);
  for (const id of [thing('lamp').id, pick().id]) {
    rig.standAt(`item:${id}`);
    draw();
    rig.press('KeyE');
    rig.frame(2);
    draw();
    freshAt(`with ${id} in the hands`);
  }
  for (const [x, z] of [[-0.5, 0.1], [1.4, 6.8], [5.5, 9.4], [10.4, 7]] as const) for (let i = 0; i < 8; i++) {
    Object.assign(rig.player, { x, z, yaw: i * Math.PI / 4, pitch: i % 2 ? -0.4 : 0 });
    rig.frame();
    draw();
    freshAt(`at ${x}, ${z}, looking ${i} eighths round`);
  }
});

it('nothing that is carried into the mine needs a new shader, on the ground or in the hands', () => {
  open();
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [17.4, 5.2]] as const) rig.walkTo(x, z);
  rig.frame(2);
  draw();
  const made = newest();
  const { items } = rig.journey;
  const outside = { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 1, yaw: 0 } } as const, inside = { at: 'floor', place: 'mine', pose: { x: 18, y: 0, z: 5.2, yaw: 0 } } as const;
  const quality = { hardnessHV: 200, toughness01: 0.8, fit01: 1, c: 0.1, s: 0.02, p: 0.1, slag: 2 };
  for (const stuff of Object.keys(STUFF)) lay({ kind: 'heap', stuff, massKg: 5, where: outside });
  for (const name of Object.keys(THINGS)) lay({ kind: 'thing', thing: name, where: outside });
  for (const part of Object.keys(PARTS)) lay({ kind: 'part', part, count: 2, quality, where: outside });
  for (const form of ['log', 'handle', 'post', 'beam', 'plank', 'billet'] as const) lay({ kind: 'timber', form, wood: 'larch', lengthM: 1.5, widthM: 0.1, thicknessM: 0.1, moisture01: 0.2, where: outside });
  rig.lookAt(18, 0.2, 5.2);
  for (const item of [...items.all()]) {
    const what = item.kind === 'heap' ? item.stuff : item.kind === 'thing' ? item.thing : item.kind === 'part' ? item.part : item.kind;
    for (const where of [inside, { at: 'hands' }] as const) {
      if (!items.move(item.id, where).ok) continue;
      rig.frame(2);
      draw();
      expect(newest() - made, `${what}, ${where.at}`).toBe(0);
    }
    items.move(item.id, outside);
  }
});

it('a loaded barrow needs none either, on its way round the bend', () => {
  rig = workshop.open();
  workshop.toYard();
  workshop.raise('barrow');
  const load = [workshop.bring({ stuff: 'charcoal', kg: 20 }, 1.6, 9)[0]!, workshop.bring({ timber: 'post', count: 1 }, 1.6, 9)[0]!, pick().id];
  for (const id of load) expect(rig.journey.items.move(id, { at: 'barrow' }).ok).toBe(true);
  rig.frame(2);
  draw();
  const made = newest();
  rig.use('barrow');
  workshop.toMine();
  rig.frame(3);
  expect(rig.state()).toMatchObject({ place: 'mine', work: 'barrow' });
  draw();
  rig.press('KeyE');
  Object.assign(rig.player, { pitch: -0.5 });
  rig.frame(2);
  draw();
  expect(newest() - made).toBe(0);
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

describe('where the old lining ends and the rock begins', () => {
  const eye = new THREE.Raycaster();
  const parts = (place: 'smithy' | 'mine') => ({ adit: game.host.scenes[place].getObjectByName('adit')!, rock: game.host.scenes[place].getObjectByName('rock')! });
  const isOf = (root: THREE.Object3D, one: THREE.Object3D | null): boolean => one !== null && (one === root || isOf(root, one.parent));

  it('the lining is seen, wherever the two lie in one plane', () => {
    open();
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [14.4, 5.65]] as const) rig.walkTo(x, z);
    rig.frame(4);
    const { adit, rock } = parts('mine');
    let both = 0;
    for (let z = 4.7; z < 5.8; z += 0.1) {
      eye.set(new THREE.Vector3(14.85, 1, z), new THREE.Vector3(0, -1, 0));
      const [lining] = eye.intersectObject(adit, true), [ground] = eye.intersectObject(rock, true);
      if (!lining || !ground || Math.abs(lining.distance - ground.distance) > 1e-3) continue;
      both++;
      const [old, stone] = [lining, ground].map(({ object }) => (object as THREE.Mesh).material as THREE.Material);
      expect(old!.polygonOffset).toBe(false);
      expect(stone).toMatchObject({ polygonOffset: true });
      expect(Math.min(stone!.polygonOffsetFactor, stone!.polygonOffsetUnits), 'a little farther from the eye').toBeGreaterThan(0);
    }
    expect(both).toBeGreaterThan(3);
  });

  const EYE_M = 1.68;
  /** What can be seen in a scene, a face only from its front, as it is drawn. */
  const solidIn = (scene: THREE.Object3D) => {
    scene.updateMatrixWorld(true);
    const solid: THREE.Object3D[] = [];
    scene.traverseVisible((one) => void (one instanceof THREE.Mesh && solid.push(one)));
    return solid;
  };

  it('round the bend the smithy shows the old drift, and never the open air behind it', () => {
    open();
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7]] as const) rig.walkTo(x, z);
    rig.frame(4);
    const drift = () => {
      const seen: THREE.Object3D[] = [];
      parts('smithy').rock.traverse((one) => void (one.visible && (one.userData.chunk as { key: Vec3 } | undefined)?.key[0]! >= 3 && seen.push(one)));
      return seen;
    };
    expect(drift(), 'from the yard it is not worth its draws').toHaveLength(0);
    rig.walkTo(12.6, 7);
    rig.frame(4);
    expect(rig.state().place).toBe('smithy');
    expect(drift().length).toBeGreaterThan(1);
    const { adit, rock } = parts('smithy');
    // The rock is told of only once somebody comes near: without it there is still no hole in the hill.
    for (const known of [true, false]) {
      rock.visible = known;
      const solid = solidIn(game.host.scenes.smithy), from = new THREE.Vector3(), to = new THREE.Vector3();
      const seen = { lining: 0, rock: 0, dark: 0 };
      for (const [x, z] of [[9.4, 7.2], [12.4, 7], [13.6, 6.8], [13.7, 5.9]] as const) for (let z1 = 4; z1 < 6.4; z1 += 0.06) for (const y of [0.05, 0.7, 1.9]) {
        from.set(x, EYE_M, z);
        eye.set(from, to.set(15, y, z1).sub(from).normalize());
        const [first] = eye.intersectObjects(solid, false), at = first?.point;
        if (isOf(adit, first?.object ?? null)) seen.lining++;
        else if (isOf(rock, first?.object ?? null)) seen.rock++;
        else if (first && first.object.name !== 'yard:ground' && at!.x > 14.4 && at!.x < 21 && Math.abs(at!.z - 5.2) < 1 && at!.y > -0.2 && at!.y < 2.2) seen.dark++;
        else expect(first?.object.name, `from ${x}, ${z} to ${y}, ${z1.toFixed(2)}: ${at?.toArray().map((v) => v.toFixed(2)).join(', ')}`).toBe('the drift');
      }
      expect(seen.lining).toBeGreaterThan(100);
      expect(known ? seen.rock : seen.dark).toBeGreaterThan(50);
    }
    rock.visible = true;
  });

  it('whoever can stand there has stone or daylight before their eyes, whichever way they look', () => {
    open();
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [14.4, 5.65]] as const) rig.walkTo(x, z);
    rig.frame(4);
    expect(rig.state().place).toBe('mine');
    const solid = solidIn(game.host.scenes.mine), walk = rig.journey.walk('mine'), from = new THREE.Vector3(), way = new THREE.Vector3();
    let stood = 0;
    for (let x = 13.7; x < 16.4; x += 0.15) for (let z = 4.4; z < 7; z += 0.1) {
      const floor = walk.floorAt(x, z, 0);
      if (floor === null || walk.blocked(x, z, floor, 1.75)) continue;
      stood++;
      from.set(x, floor + EYE_M, z);
      for (let n = 0; n < 36; n++) {
        // Between two stones there can be a slit finer than a pixel, which is not a hole: a hair to the side there is stone again.
        const meets = (aside: number) => {
          eye.set(from, way.set(Math.cos((n * Math.PI) / 18 + aside), -0.1, Math.sin((n * Math.PI) / 18 + aside)).normalize());
          return eye.intersectObjects(solid, false)[0];
        };
        const first = meets(0) ?? meets(0.01) ?? meets(-0.01);
        expect(first, `from ${x.toFixed(2)}, ${z.toFixed(2)} at ${n * 10} degrees there is nothing`).toBeDefined();
        expect(first!.distance, `from ${x.toFixed(2)}, ${z.toFixed(2)} the wall is in the eye`).toBeGreaterThan(0.1);
      }
    }
    expect(stood).toBeGreaterThan(60);
  });

  it('no rock stands in the open before the lining, seen from behind', () => {
    open();
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [14.4, 5.65]] as const) rig.walkTo(x, z);
    rig.frame(4);
    const { line, linedToX, widthM } = SITE.adit, corner = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    /** Inside the slanting leg, and past the corner of the south wall. */
    const inLeg = (p: THREE.Vector3) => p.x < linedToX + 0.26 && p.x > line[1][0] && p.z > line[2][1] + widthM / 2 - 0.02 && p.y > 0.05 && p.y < 1.95;
    let walls = 0;
    parts('mine').rock.traverse((one) => {
      if (!(one instanceof THREE.Mesh) || !one.userData.chunk) return;
      const at = (one.geometry as THREE.BufferGeometry).getAttribute('position');
      for (let t = 0; t < at.count; t += 3) {
        for (const [k, v] of [a, b, c].entries()) v.fromBufferAttribute(at, t + k);
        walls++;
        if (b.clone().sub(a).cross(corner.copy(c).sub(a)).length() < 1e-9) continue;
        expect(inLeg(corner.copy(a).add(b).add(c).divideScalar(3)), `rock at ${corner.toArray().map((v) => v.toFixed(2)).join(', ')}`).toBe(false);
      }
    });
    expect(walls).toBeGreaterThan(500);
  });
});
