/** Timber under the roof, by hand: a set stood across the drift, knocked out with a hammer, found on the floor and stood again. */
import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { NewItem, TimberItem, Where } from '../src/contracts/item';
import { CUTS, SEASONED } from '../src/game/building/timber';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });
const { scenes } = vi.hoisted(() => ({ scenes: { mine: null as THREE.Scene | null } }));
vi.mock('../src/world/mine', async (actual) => {
  const real = await actual<typeof import('../src/world/mine')>();
  return { ...real, createMineScene: () => (scenes.mine = real.createMineScene()) };
});
let rig: JourneyRig;
afterEach(() => rig.close());

const items = () => rig.journey.items;
const give = (item: NewItem) => {
  const done = items().add(item, 'gift');
  if (!done.ok) throw new Error(done.why);
  return done.id;
};
const timber = () => items().all().filter((item): item is TimberItem => item.kind === 'timber');
const lying = () => timber().filter(({ where }) => where.at === 'floor' && where.place === 'mine');

const sets = () => rig.rock.near().props;
/** Between the two sets the first miners left, looking along the drift. */
const intoDrift = () => {
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [16.9, 5.2]] as const) expect(rig.walkTo(x, z)).toBe(true);
  Object.assign(rig.player, { yaw: -Math.PI / 2, pitch: 0 });
  rig.frame();
};
/** Two posts and a cap on the floor there. */
const bringSet = () => (['post', 'post', 'beam'] as const).map((form, i) => {
  const { count: _, ...size } = CUTS[form];
  return give({ kind: 'timber', form, wood: 'larch', ...size, moisture01: SEASONED, where: { at: 'floor', place: 'mine', pose: { x: 16.4, y: 0, z: 5 + 0.2 * i, yaw: 0 } } });
});
/** With a post in the hands: lifts it, and drives the wedge until it rings. Gives the prop. */
const stand = () => {
  const before = sets().length;
  for (let i = 0; i < 8 && sets().length === before; i++) {
    rig.swing(0.4);
    rig.frame(3);
  }
  expect(sets()).toHaveLength(before + 1);
  return sets().at(-1)!;
};
/** Where the parts of this mesh of the fittings stand, near an x. */
const drawn = (n: number, x: number) => {
  const mesh = scenes.mine!.getObjectByName('fittings')!.children[n] as THREE.InstancedMesh, at = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, at);
    const position = new THREE.Vector3(), size = new THREE.Vector3(), turn = new THREE.Quaternion();
    at.decompose(position, turn, size);
    return { position, size, along: new THREE.Vector3(0, 1, 0).applyQuaternion(turn) };
  }).filter(({ position }) => Math.abs(position.x - x) < 0.05);
};

it('a set stands across the way the player looked, as the rock holds it, and is drawn so', () => {
  rig = openJourney();
  intoDrift();
  const [post] = bringSet();
  items().move(post!, { at: 'hands' });
  rig.frame(2);
  const set = stand();
  expect(set).toMatchObject({ kind: 'set', yaw: rig.player.yaw });
  const [left, right, ...more] = drawn(0, set.at[0]);
  expect(more).toEqual([]);
  // The player looks along x, so its posts stand north and south of the way, and its cap lies between them.
  expect(Math.abs(left!.position.z - right!.position.z)).toBeCloseTo(set.widthM - set.thicknessM, 6);
  const cap = drawn(1, set.at[0]).find(({ size }) => size.y > 1)!;
  expect(Math.abs(cap.along.z)).toBeCloseTo(1, 6);
  expect(rig.walkTo(set.at[0] + 0.6, 5.2), 'and the way goes through under it').toBe(true);
});

it('a set is knocked out with the hammer, lies where it stood, and stands again', () => {
  rig = openJourney();
  intoDrift();
  const parts = bringSet();
  items().move(parts[0]!, { at: 'hands' });
  rig.frame(2);
  const { at } = stand();
  expect(lying(), 'it is in the set').toHaveLength(0);
  const aim = () => {
    rig.lookAt(at[0], 1, 5.2 - 0.645);
    rig.frame(2);
  };
  const pick = items().all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
  items().move(pick.id, { at: 'hands' });
  aim();
  expect(rig.hud.setPrompt).toContain('a hammer or a sledge knocks it out');
  rig.swing();
  rig.seconds(0.5);
  expect(sets(), 'a pick does nothing to it').toHaveLength(3);
  items().move(pick.id, { at: 'floor', place: 'mine', pose: { x: 16, y: 0, z: 5.2, yaw: 0 } });
  const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'hands' } });
  aim();
  expect(rig.hud.setPrompt).toContain('Hold left mouse, then let go — knock the prop out');
  rig.swing(0.1);
  rig.seconds(0.5);
  expect(sets(), 'nor does a tap to listen').toHaveLength(3);
  rig.swing(0.6);
  rig.seconds(1);
  expect(sets()).toHaveLength(2);
  expect(lying().map(({ form }) => form).sort()).toEqual(['beam', 'post', 'post']);
  for (const { where } of lying()) expect(Math.hypot((where as Extract<Where, { at: 'floor' }>).pose.x - at[0], (where as Extract<Where, { at: 'floor' }>).pose.z - at[2])).toBeLessThan(0.5);

  items().move(hammer, { at: 'belt', slot: 0 });
  for (const { id } of lying()) rig.standAt(`item:${id}`);
  rig.use(`item:${lying().find(({ form }) => form === 'post')!.id}`);
  expect(items().inHands()).toMatchObject({ kind: 'timber', form: 'post' });
  Object.assign(rig.player, { x: 16.9, z: 5.2, yaw: -Math.PI / 2, pitch: 0 });
  rig.frame(2);
  expect(stand()).toMatchObject({ kind: 'set', wood: 'larch', heightM: expect.closeTo(2, 0) });
  expect(lying()).toHaveLength(0);
  const { in: came, out } = items().ledger(), sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  expect(items().all().reduce((mass, item) => mass + items().massKg(item), 0)).toBeCloseTo(sum(came) - sum(out), 6);
});
