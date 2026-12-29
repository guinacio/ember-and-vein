/** Where the Journey and the workshop meet: the ground before the gate, what lies about at the start, and the plans in the ledger. */
import { Box3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { YARD_WAYS } from '../src/core/building/sites';
import { startingItems } from '../src/core/journey/start';
import { YARD_SPOTS } from '../src/game/building/builds';
import { COT, LAID, NAILS, STAND } from '../src/world/journey';
import { ROOM } from '../src/world/layout';
import { make, STEEL } from './helpers/madePieces';
import { bring, canTake, choose, items, named, open, page, raise, rig, toMine, toYard } from './helpers/workshop';

/** What an item fills of the room (m). The reticle's box is a little larger than the thing. */
const boxOf = (id: number) => new Box3().setFromObject(rig.journey.fixtures('smithy').find((one) => one.id === `item:${id}`)!.object).expandByScalar(-0.04);

vi.setConfig({ testTimeout: 60_000 });
afterEach(() => rig.close());

const within = ({ x, z }: { x: number; z: number }, marginM: number) =>
  YARD_WAYS.filter((way) => x > way.minX - marginM && x < way.maxX + marginM && z > way.minZ - marginM && z < way.maxZ + marginM).map(({ why }) => why);

describe('the ground before the gate', () => {
  it('has room for all that comes in and for the stand, clear of the walls', () => {
    open();
    const walk = rig.journey.walk('smithy');
    for (const spot of [...LAID, STAND]) {
      expect(within(spot, -0.3), JSON.stringify(spot)).toContain('That ground is kept clear before the gate.');
      expect(walk.blocked(spot.x, spot.z, 0, 1.7), JSON.stringify(spot)).toBe(false);
    }
  });

  it('what lies there in rows can all be taken', () => {
    open();
    const ids = LAID.map(({ x, z }) => {
      const put = items().add({ kind: 'heap', stuff: 'firebrick', massKg: 60, where: { at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } } }, 'gift');
      return put.ok ? put.id : -1;
    });
    rig.frame();
    for (const id of ids) expect(canTake(id), JSON.stringify(items().get(id)?.where)).toBe(true);
  });
});

describe('the salvage', () => {
  it('leaves the ways through the yard free, and can all be reached but for what is under the hood', () => {
    open();
    for (const { item: { where } } of startingItems()) if (where.at === 'floor' && where.pose.z > 2.9) expect(within(where.pose, 0), JSON.stringify(where.pose)).toEqual([]);
    for (const item of items().all()) if (item.where.at !== 'away') expect(canTake(item.id), item.kind === 'thing' ? item.thing : item.kind).toBe(true);
  });

  it('hangs head up on its nails, flat against the wall, over the cot and beside each other', () => {
    open();
    const hung = items().all().filter(({ where }) => where.at === 'floor' && where.pose.roll).map(({ id }) => boxOf(id)).sort((a, b) => a.min.x - b.min.x);
    expect(hung).toHaveLength(NAILS.x.length);
    hung.forEach(({ min, max }, i) => {
      expect(max.y).toBeCloseTo(NAILS.y + 0.075, 2);
      expect(min.y).toBeGreaterThan(COT.topY + 0.2);
      expect(max.z).toBeLessThan(ROOM.maxZ);
      expect(max.z - min.z).toBeLessThan(0.16);
      if (i) expect(min.x).toBeGreaterThan(hung[i - 1]!.max.x);
    });
  });
});

it('the blade over the hearth shows its side to the room', () => {
  open();
  const knife = items().add({ ...make({ name: 'Knife', lengthM: 0.35, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.02, 0.004]], iron: STEEL, hv: 600 }), where: { at: 'holder', holder: 'pegs', slot: 0 } }, 'gift');
  if (!knife.ok) throw new Error(knife.why);
  rig.frame();
  const { min, max } = boxOf(knife.id);
  expect(max.y - min.y).toBeGreaterThan(0.03);
  expect(max.z - min.z).toBeLessThan(0.015);
});

describe('a plan chosen in the ledger', () => {
  const told = () => rig.said.at(-1);

  it('that cannot be set about says why, and the book is shut so that it can be read', () => {
    open();
    choose('chimney30');
    expect(told()).toBe('First: clear the hearth.');
    expect(page()).toBeNull();
    choose('roastPit');
    expect(told()).toBe('Roast pit: its place is staked out in the yard. Look at it there.');
    toYard();
    choose('clearHearth');
    expect(told()).toBe('Clear the hearth: its place is in the smithy. Look at it there.');
    toMine();
    choose('oreBin');
    expect(told()).toBe('Go back to the smithy for that.');
    expect(rig.state().work).toBeNull();
  });

  it('is staked out where it goes in the yard, until something of it stands there', () => {
    open();
    const stakes = () => {
      const mesh = rig.world.scene.getObjectByName('stakes')!;
      return mesh.visible ? new Box3().setFromObject(mesh) : null;
    };
    expect(stakes()).toBeNull();
    choose('roastPit');
    const { x, z } = YARD_SPOTS.roastPit, box = stakes()!;
    expect([(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2]).toEqual([expect.closeTo(x, 2), expect.closeTo(z, 2)]);
    expect(box.max.y).toBeGreaterThan(0.3);
    // Another plan, another place; one in the house needs none.
    choose('clamp');
    expect(stakes()!.min.x).toBeLessThan(box.min.x - 1);
    choose('clearHearth');
    expect(stakes()).toBeNull();
    choose('roastPit');
    // Begun and left again, nothing stands there yet.
    bring({ stuff: 'fieldstone', kg: 40 }, YARD_SPOTS.roastPit.x + 1.6, YARD_SPOTS.roastPit.z + 0.2);
    toYard();
    rig.use('site:roastPit');
    expect(rig.state().work).not.toBeNull();
    rig.press('KeyE');
    rig.frame(2);
    expect(rig.state().work).toBeNull();
    expect(stakes()).not.toBeNull();
    raise('roastPit');
    expect(stakes()).toBeNull();
  });

  it('that stands says so on its page, and cannot be chosen again', () => {
    open();
    raise('clearHearth');
    choose('clearHearth');
    expect(page()).toMatchObject({ entry: 'plan:clearHearth' });
    expect(page()!.text).toContain('It stands.');
    rig.press('Tab');
    expect(named('oilPot').where.at).toBe('floor');
  });
});
