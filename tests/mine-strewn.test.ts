/** What lies or hangs about in the mine when the rock under or behind it goes: it goes down with it, and nothing else moves. */
import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { Item, Where } from '../src/contracts/item';
import type { PropSpec, Vec3 } from '../src/contracts/rock';
import { rockWalk } from '../src/core/rockWalk';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });
let rig: JourneyRig;
afterEach(() => rig.close());

const thing = (name: string) => rig.journey.items.all().find((item) => item.kind === 'thing' && item.thing === name)!;
const poseOf = (id: number) => (rig.journey.items.get(id)!.where as Extract<Where, { at: 'floor' }>).pose;
const lay = (item: Readonly<Item>, place: 'smithy' | 'mine', x: number, y: number, z: number) => void rig.journey.items.move(item.id, { at: 'floor', place, pose: { x, y, z, yaw: 0 } });
const walk = (...to: [number, number][]) => to.forEach(([x, z]) => rig.walkTo(x, z));
const edge = { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 };
const strike = (at: Vec3, dir: Vec3, energyJ = 100) => rig.rock.send({ type: 'blow', at, dir, energyJ, edge });
/** What came loose is carried away. */
const clear = () => {
  for (const { id } of rig.rock.near().bodies) rig.rock.send({ type: 'take', body: id, maxKg: 1e4 });
  rig.frame(4);
};
/** Every move of an item from now on. */
const moves = () => {
  const seen: number[] = [];
  rig.journey.items.subscribe((change) => void (change.type === 'moved' && seen.push(change.item.id)));
  return seen;
};

it('a tool goes down with the ground that is dug from under it, and one beside the pit stays', () => {
  rig = openJourney();
  walk([1.4, 1.9], [1.4, 3.6], [5.5, 9.4], [5.5, 10.4]);
  const sledge = thing('sledge'), bar = thing('pryBar');
  lay(sledge, 'smithy', 5.5, 0, 11.8);
  lay(bar, 'smithy', 7.4, 0, 12.8);
  rig.seconds(0.5);
  const seen = moves();
  const under = () => rockWalk(() => rig.rock.near().chunks).floorAt(5.5, 11.8, 0)!;
  for (let round = 0; round < 12 && under() > -0.15; round++) {
    const y = under();
    for (const dx of [-0.3, 0, 0.3]) for (const dz of [-0.3, 0, 0.3]) strike([5.5 + dx, y, 11.8 + dz], [0, -1, 0]);
    rig.frame(4);
    clear();
  }
  rig.seconds(0.5);
  const floor = under();
  expect(floor, 'the ground did go').toBeLessThan(-0.15);
  expect(poseOf(sledge.id)).toMatchObject({ x: 5.5, y: floor, z: 11.8 });
  expect(poseOf(bar.id).y).toBe(0);
  expect(seen).not.toContain(bar.id);
  expect(seen.length, 'moved when the ground went, and not all the time').toBeLessThan(10);
});

/** To the bare face with the lamp hung somewhere by `L`. */
const hangLamp = (x: number, y: number, z: number) => {
  rig.use(`item:${thing('lamp').id}`);
  walk([1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [19.2, 5.2]);
  return () => {
    rig.lookAt(x, y, z);
    rig.press('KeyL');
    rig.seconds(0.5);
    return thing('lamp').id;
  };
};

it('a lamp hangs on while its wall stands, and drops to the floor when the block it hung on is gone', () => {
  rig = openJourney();
  const id = hangLamp(20.2, 1.5, 5.2)();
  const hung = poseOf(id);
  expect(hung.y).toBeGreaterThan(0.9);
  const seen = moves();
  strike([20.2, 0.3, 4.6], [1, 0, 0]);
  rig.seconds(1);
  expect(seen, 'rock went elsewhere').toEqual([]);
  // Harder than anyone hits, round where it hangs and deeper each time.
  let rounds = 0;
  for (; rounds < 12 && poseOf(id).y === hung.y; rounds++) {
    for (const y of [1.3, 1.5, 1.7]) for (const z of [5, 5.2, 5.4]) strike([20.21 + 0.04 * rounds, y, z], [1, 0, 0], 2500);
    rig.frame(4);
    clear();
  }
  rig.seconds(1);
  const { x, y, z } = poseOf(id);
  expect(y).toBeLessThan(0.5);
  // Down, and off what still stands out below: not into it.
  expect(Math.hypot(x - hung.x, z - hung.z)).toBeLessThan(0.23);
  const bulges = new THREE.Raycaster(new THREE.Vector3(x, hung.y, z), new THREE.Vector3(0, -1, 0)).intersectObject(rig.scenes.mine, true)
    .find(({ object }) => object.userData.chunk);
  expect(bulges!.point.y).toBeLessThan(y + 0.06);
  expect(rig.state().lamp).toEqual({ carried: false, lit: true });
});

it('a lamp hangs on wherever the rough wall takes it', () => {
  rig = openJourney();
  const hang = hangLamp(20.2, 1.5, 5.2);
  hang();
  for (const [x, y, z] of [[20.2, 1.2, 4.9], [20.2, 1.6, 5.6], [19, 1.4, 4.4], [18.7, 1.7, 4.4], [19.4, 1.3, 6], [18.9, 1.6, 6], [19.7, 1.5, 6]] as const) {
    rig.press('KeyL');
    rig.frame(2);
    expect(rig.state().lamp).toMatchObject({ carried: true });
    rig.lookAt(x, y, z);
    rig.press('KeyL');
    rig.frame(2);
    const { y: hungY } = poseOf(thing('lamp').id);
    // A blow elsewhere makes the rock look over what hangs on it.
    strike([20.2, 0.2, 4.6], [1, 0, 0], 2500);
    rig.seconds(0.5);
    expect(poseOf(thing('lamp').id).y, `at ${x}, ${y}, ${z}`).toBe(hungY);
  }
});

it('a lamp on a prop drops when the prop is knocked away', () => {
  rig = openJourney();
  const hang = hangLamp(18.2, 1.4, 5.2);
  const prop: PropSpec = { id: 700, at: [18.2, 0, 5.2], yaw: 0, kind: 'prop', heightM: 2, widthM: 0, thicknessM: 0.14, wood: 'larch', moisture01: 0.2, tight01: 0.5 };
  rig.rock.send({ type: 'setProp', prop });
  rig.seconds(0.5);
  const id = hang();
  expect(poseOf(id).y).toBeGreaterThan(0.6);
  rig.seconds(1);
  expect(poseOf(id).y, 'it hangs').toBeGreaterThan(0.6);
  rig.rock.send({ type: 'knockProp', id: 700 });
  rig.seconds(0.5);
  expect(poseOf(id).y).toBeCloseTo(0, 1);
});
