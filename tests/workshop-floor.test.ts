/** What the player's work leaves on the floor, where the hands can get at it, and the barrow that brings it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3 } from 'three';
import type { FloorBox } from '../src/contracts/world';
import type { TimberItem } from '../src/contracts/item';
import { SITE } from '../src/contracts/site';
import { YARD_THINGS } from '../src/core/building/sites';
import { overlap } from '../src/game/building/placing';
import { ROOM } from '../src/world/layout';
import { bring, canTake, floor, heap, items, kgOf, named, open, place, provides, raise, rig, toMine, toYard, workOn, workshop } from './helpers/workshop';

vi.setConfig({ testTimeout: 60_000 });
afterEach(() => rig.close());

const timbers = (form: string) => items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === form);
const inBarrow = () => items().all().filter((item) => item.where.at === 'barrow');
const load = (id: number) => {
  const moved = items().move(id, { at: 'barrow' });
  if (!moved.ok) throw new Error(moved.why);
};
const tip = () => {
  rig.left(true);
  rig.frame();
  rig.left(false);
  rig.frame();
};

describe('the barrow', () => {
  const ready = () => {
    open();
    toYard();
    raise('barrow');
  };
  const wheelToMine = () => {
    rig.use('barrow');
    toMine();
    rig.frame(3);
    expect(rig.state()).toMatchObject({ place: 'mine', work: 'barrow' });
  };

  it('stays in the hands that push it, whoever asks meanwhile what there is to use', () => {
    ready();
    rig.standAt('barrow');
    // As the browser's own tests do between two frames, and any tool may.
    rig.journey.fixtures('smithy');
    rig.press('KeyE');
    expect(rig.state().work).toBe('barrow');
    for (const x of [0.6, 1.3]) expect(rig.walkTo(x, 9.5)).toBe(true);
    rig.journey.fixtures('smithy');
    expect(rig.walkTo(1.6, 7)).toBe(true);
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    expect(rig.walkTo(1.4, 9), 'and the player walks away from it').toBe(true);
  });

  it('is never set down in a wall: it stands beside it, and the player walks away', () => {
    ready();
    wheelToMine();
    for (const yaw of [0, Math.PI / 2, Math.PI]) {
      if (!rig.state().work) rig.use('barrow');
      Object.assign(rig.player, { x: 16.85, z: 5.2, yaw });
      rig.frame(2);
      rig.press('KeyE');
      expect(rig.state().work).toBeNull();
      const { x, z } = workshop().barrow!;
      expect(z, 'between the walls of the drift').toBeGreaterThan(4.6);
      expect(z).toBeLessThan(5.8);
      expect(Math.hypot(x - rig.player.x, z - rig.player.z)).toBeCloseTo(1, 1);
    }
    expect(rig.walkTo(15.6, 5.2) || rig.walkTo(18, 5.2)).toBe(true);
  });

  it('gives back what lies in it on either side of the bend', () => {
    ready();
    const [sand] = bring({ stuff: 'sand', kg: 60 }, 1.6, 9);
    load(sand!);
    load(named('Pick').id);
    rig.frame(2);
    expect(canTake(sand!)).toBe(true);
    wheelToMine();
    rig.press('KeyE');
    rig.frame(5);
    expect(canTake(sand!), 'in the mine').toBe(true);
    expect(canTake(named('Pick').id)).toBe(true);
  });

  it('keeps loose charcoal within the boards without shrinking its pickup target', () => {
    ready();
    const [id] = bring({ stuff: 'charcoal', kg: 40 }, 1.6, 9);
    rig.frame(2);
    const target = () => rig.journey.fixtures('smithy').find((one) => one.id === `item:${id}`)!.object;
    const width = () => {
      const { min, max } = new Box3().setFromObject(target().clone());
      return max.x - min.x;
    };
    const onFloor = width();
    load(id!);
    rig.frame(2);
    const object = target();
    // One heap and its reticle target. Measure detached copies in tray coordinates.
    const heap = object.parent!.children.find((child) => child !== object)!;
    const { min, max } = new Box3().setFromObject(heap.clone());
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(0.251);
    expect(min.z).toBeGreaterThanOrEqual(-0.471);
    expect(max.z).toBeLessThanOrEqual(0.231);
    expect(onFloor).toBeGreaterThan(0.6);
    expect(width()).toBeCloseTo(onFloor);
    expect(canTake(id!)).toBe(true);
  });

  it('gives back small things and light heaps too', () => {
    ready();
    const [nails] = bring({ part: 'nail', count: 20 }, 1.6, 9), [clay] = bring({ stuff: 'clay', kg: 25 }, 1.6, 9);
    for (const id of [nails!, clay!, named('lamp').id]) {
      load(id);
      rig.frame(2);
      expect(canTake(id)).toBe(true);
      items().move(id, floor(1.4, 6));
    }
    rig.standAt('barrow:tray');
  });

  it('is tipped only on open floor, and keeps its load before rock or a wall', () => {
    ready();
    const [post, other] = bring({ timber: 'post', count: 2 }, 1.6, 9), pick = named('Pick').id;
    for (const id of [post!, other!, pick]) load(id);
    wheelToMine();
    Object.assign(rig.player, { x: 16.85, z: 5.23, yaw: 0 });
    rig.frame(2);
    tip();
    expect(rig.said.at(-1)).toContain('no open floor');
    expect(inBarrow()).toHaveLength(3);
    Object.assign(rig.player, { x: 16.4, z: 5.2, yaw: -Math.PI / 2 });
    rig.frame(2);
    tip();
    expect(inBarrow()).toHaveLength(0);
    rig.player.x = 15;
    rig.frame(2);
    rig.press('KeyE');
    for (const id of [post!, other!, pick]) expect(canTake(id), items().get(id)!.kind).toBe(true);
  });
});

describe('on a tool rack', () => {
  it('found tools and a forged pick all hang flat to the wall, the head over the pegs and the handle down', () => {
    open();
    items().move(named('basket').id, { at: 'back' });
    const { id: rack } = place('toolRack', 1.6, 1.36, -Math.PI / 2);
    const TOOLS = ['axe', 'sledge', 'woodSaw', 'pryBar', 'Pick'], tools = TOOLS.map((name) => named(name).id);
    tools.forEach((id, slot) => expect(items().move(id, { at: 'holder', holder: rack, slot }).ok).toBe(true));
    rig.frame(2);
    const { slots } = provides().holders.find((one) => one.id === rack)!;
    tools.forEach((id, slot) => {
      // The reticle's box is a little larger than the thing.
      const easyM = 0.04, { object } = rig.journey.fixtures('smithy').find((one) => one.id === `item:${id}`)!;
      const box = new Box3().setFromObject(object).expandByScalar(-easyM), { x, y, z } = slots[slot]!;
      expect(box.max.y - y, `${slot}: up`).toBeGreaterThan(0);
      expect(box.max.y - y, `${slot}: up`).toBeLessThan(0.1);
      expect(y - box.min.y, `${slot}: down`).toBeGreaterThan(0.45);
      expect(x - box.min.x, `${slot}: out from the wall`).toBeLessThan(0.12);
      expect(box.max.x, `${slot}: out of the wall`).toBeLessThan(ROOM.maxX);
      expect(Math.max(box.max.z - z, z - box.min.z), `${slot}: to the side`).toBeLessThan(0.28);
      if (TOOLS[slot] !== 'sledge') return;
      const parts = object.children.map((part) => new Box3().setFromObject(part)), wideM = ({ min, max }: Box3) => max.z - min.z;
      const head = parts.reduce((a, b) => (wideM(b) > wideM(a) ? b : a));
      expect(head.min.y, 'the head of the sledge is at the pegs').toBeGreaterThan(y - 0.1);
    });
  });
});

describe('what is laid on the floor', () => {
  it('parts of a rack taken down lie in the room, before the wall it hung on', () => {
    open();
    // Two by the east wall under the hole in the roof, where the basket lay, and one between the cot and the door.
    items().move(named('basket').id, { at: 'back' });
    const from = { x: 1.6, z: 1.36, yaw: -Math.PI / 2 };
    for (const [plan, at, near] of [['toolRack', from, { x: ROOM.maxX - 0.35 }], ['shelf', from, { x: ROOM.maxX - 0.4 }], ['barRack', { x: 0.55, z: 1.2, yaw: Math.PI }, { z: ROOM.maxZ - 0.62 }]] as const) {
      const { id } = place(plan, at.x, at.z, at.yaw);
      const before = new Set(items().all().map((item) => item.id));
      Object.assign(rig.player, { ...at, ...near, pitch: 0 });
      rig.hold('ShiftLeft');
      rig.frame();
      rig.journey.fixtures('smithy').find((one) => one.id === `holder:${id}`)!.use();
      rig.hold();
      rig.frame(2);
      const parts = items().all().filter((item) => !before.has(item.id));
      expect(parts.length, plan).toBeGreaterThan(0);
      for (const part of parts) {
        expect(canTake(part.id), `${plan}: ${part.kind}`).toBe(true);
        items().move(part.id, { at: 'away', why: 'out of the way' });
      }
    }
  });

  it('loose stuff joins a heap of its own kind that lies by, whatever else lies nearer', () => {
    open();
    toYard();
    // Where the trough's mortar is laid, there lies a heap of sand, and a little further one of mortar.
    bring({ stuff: 'sand', kg: 40 }, 2.2, 13);
    bring({ stuff: 'mortar', kg: 5 }, 2.5, 13.1);
    bring({ stuff: 'quicklime', kg: 5 }, 1.6, 11.6);
    rig.use('trough');
    workOn();
    expect(heap('mortar')).toHaveLength(1);
    expect(kgOf('mortar')).toBe(27);
  });

  it('logs lie on level ground, and what is sawn from them in piles that the hands can reach, no piece inside another', () => {
    open();
    toYard();
    rig.walkTo(0.9, 11.6);
    for (const thing of ['axe', 'woodSaw']) for (const x of [-1.4, 2.6]) bring({ thing }, x, 14);
    for (const wood of ['larch', 'ash', 'oak']) {
      rig.use(`tree:${wood}`);
      workOn();
    }
    const logs = timbers('log');
    expect(logs).toHaveLength(18);
    for (const { where } of logs) {
      if (where.at !== 'floor') throw new Error('not on the floor');
      expect(where.pose.x > SITE.bog.minX - 0.9 && where.pose.z < SITE.bog.maxZ, 'not over the bog').toBe(false);
    }
    const ground = ({ where, lengthM, widthM }: TimberItem): FloorBox => {
      if (where.at !== 'floor') throw new Error('not on the floor');
      const { x, z, yaw } = where.pose, across = Math.abs(Math.sin(yaw)) > 0.5;
      const [w, d] = across ? [widthM, lengthM] : [lengthM, widthM];
      return { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
    };
    const wheel = vi.spyOn(rig.host.input, 'wheelDelta');
    for (const [n, form] of ['post', 'plank', 'beam', 'billet'].entries()) {
      Object.assign(rig.player, { x: -1.9, z: 11.6 });
      rig.use('trestles');
      wheel.mockReturnValue(1);
      for (let i = 0; i < 6 && !rig.hud.setPrompt?.toString().includes(['a post', 'three planks', 'a beam', 'six billets'][n]!); i++) rig.frame();
      wheel.mockReturnValue(0);
      // Two logs, one after the other: the second's pieces go on top of the first's.
      workOn(8);
      if (rig.state().work) rig.press('KeyE');
      const pieces = timbers(form);
      expect(pieces.length, form).toBeGreaterThan(0);
      for (const piece of pieces) expect(YARD_THINGS.some((box) => overlap(box, ground(piece))), `${form} in a build`).toBe(false);
      expect(canTake(pieces.at(-1)!.id), form).toBe(true);
    }
    const lies = items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.where.at === 'floor');
    expect(lies.length).toBe(18 - 8 + 2 * (1 + 3 + 1 + 6));
    const y = ({ where }: TimberItem) => (where.at === 'floor' ? where.pose.y : NaN);
    lies.forEach((a, i) => lies.slice(i + 1).forEach((b) => {
      const apart = y(a) + a.thicknessM <= y(b) || y(b) + b.thicknessM <= y(a);
      expect(apart || !overlap(ground(a), ground(b)), `a ${a.form} at ${y(a)} in a ${b.form} at ${y(b)}`).toBe(true);
    }));
  });
});
