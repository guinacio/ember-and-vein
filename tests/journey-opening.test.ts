/** The first ten minutes (docs/06 §2): the letter in the first look, one repair, and the fire it gives. */
import { Object3D, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Provides } from '../src/contracts/building';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { kindling01 } from '../src/game/kindling';
import { createFireLights } from '../src/world/hearth';
import { LETTER } from '../src/world/journey';

let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
const items = () => rig.journey.items;
const stations = (): Provides['stations'] => rig.journey.provides().stations;
const prompt = () => String(rig.hud.setPrompt ?? '');
const thing = (name: string) => items().all().find((item) => item.kind === 'thing' && item.thing === name)!;
const pick = () => items().all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
const PICK = 'That is fire enough for the pick. Its point is rolled over.';

describe('the first look', () => {
  afterEach(() => rig.close());

  it('has the letter near its middle and the pick below, and only then says that there is one', () => {
    open();
    const { camera } = rig.host.cameraRig;
    camera.updateMatrixWorld();
    const seen = new Vector3(LETTER.x, LETTER.y, LETTER.z).project(camera);
    expect(Math.abs(seen.x)).toBeLessThan(0.25);
    expect(Math.abs(seen.y)).toBeLessThan(0.4);
    const { where } = pick();
    const lies = where.at === 'floor' && new Vector3(where.pose.x, 0, where.pose.z).project(camera);
    expect(lies).toMatchObject({ x: expect.closeTo(0, 0) });
    expect(Math.abs((lies as Vector3).y)).toBeLessThan(1);
    rig.seconds(13);
    expect(rig.said).not.toContain('There is a letter nailed to the hearth.');
    rig.seconds(3);
    expect(rig.said).toContain('There is a letter nailed to the hearth.');
  });

  it('does not count the time behind the title card', () => {
    open();
    rig.frame(20 * 30, false);
    rig.seconds(5);
    expect(rig.said).not.toContain('There is a letter nailed to the hearth.');
    rig.seconds(11);
    expect(rig.said).toContain('There is a letter nailed to the hearth.');
  });

  it('waits with it while the player is in the hill', () => {
    open();
    Object.assign(rig.player, { x: 13.4, z: 6.8 });
    rig.walkTo(15, 5.3);
    expect(rig.state().place).toBe('mine');
    rig.seconds(20);
    expect(rig.said).not.toContain('There is a letter nailed to the hearth.');
  });

  it('says nothing of the letter to whoever has read it', () => {
    open();
    rig.use('letter');
    rig.press('Tab');
    rig.seconds(20);
    expect(rig.said).not.toContain('There is a letter nailed to the hearth.');
  });

  it('teaches walking, and no more of it after the first steps', () => {
    open();
    rig.frame();
    expect(prompt()).toContain('W A S D — walk');
    for (const key of ['KeyW', 'KeyA', 'KeyW']) rig.press(key, 4);
    rig.frame();
    expect(prompt()).not.toContain('W A S D');
  });
});

describe('the fallen hood', () => {
  afterEach(() => rig.close());

  it('lies on the fire: nothing is lit and no fuel goes on before it is off', () => {
    open();
    expect(stations().has('hearth')).toBe(false);
    expect(() => rig.standAt('hearth')).toThrow('Nowhere to use');
    items().add({ kind: 'heap', stuff: 'charcoal', massKg: 2, where: { at: 'hands' } }, 'yard');
    expect(() => rig.standAt('fuel')).toThrow('Nowhere to use');
    rig.lookAt(-1, 1, -1.85);
    Object.assign(rig.player, { x: -0.95, z: -0.85, yaw: 0, pitch: -0.55 });
    rig.frame(2);
    expect(prompt()).toBe('E — clear the hearth: lift the fallen stones');
  });

  it('comes off in six strokes that want nothing, and gives the hearth and what lay under it', () => {
    open();
    for (const name of ['temperPlate', 'oilPot', 'compass']) expect(thing(name).where.at, name).toBe('away');
    rig.use('site:clearHearth');
    for (let i = 0; i < 5; i++) rig.swing(0.4);
    expect(stations().has('hearth')).toBe(false);
    rig.swing(0.4);
    rig.frame(2);
    expect(stations().has('hearth')).toBe(true);
    for (const name of ['temperPlate', 'oilPot', 'compass']) expect(thing(name).where.at, name).toBe('floor');
    // The last words are those the player reads: they were once said over by "Clear the hearth: done."
    expect(rig.said.at(-1)).toContain('Under the stones lay an iron plate, an oil pot and a compass.');
    rig.standAt('hearth');
    expect(prompt()).toContain('strike flint into the kindling');
  });

  it('is still off after a reload', async () => {
    open();
    rig.clearHearth();
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    expect(stations().has('hearth')).toBe(true);
    expect(() => rig.standAt('site:clearHearth')).toThrow('Nowhere to use');
  });
});

describe('the first fire', () => {
  afterEach(() => rig.close());

  it('leads to the pick, until that has been under the hammer', () => {
    open();
    rig.clearHearth();
    rig.use('hearth');
    expect(rig.said).toContain('The kindling catches.');
    rig.seconds(3);
    expect(rig.said).not.toContain(PICK);
    rig.seconds(4);
    expect(rig.said.filter((one) => one === PICK)).toHaveLength(1);
    rig.seconds(30);
    expect(rig.said.filter((one) => one === PICK)).toHaveLength(1);
  });

  it('says nothing of a pick that has been drawn out', () => {
    open();
    rig.clearHearth();
    const { id, ...was } = pick();
    if (was.kind !== 'piece') throw new Error('no pick');
    items().change(id, { record: { ...was.record, blows: 12 } });
    rig.use('hearth');
    rig.seconds(10);
    expect(rig.said).not.toContain(PICK);
  });
});

describe('before anything has come', () => {
  afterEach(() => rig.close());

  it('the gate says what it is for, and leaves E to whoever has their hands full', () => {
    open();
    rig.standAt('gate');
    expect(prompt()).toContain('Letters and parcels come here   ·   none today');
    items().move(thing('hammer').id, { at: 'hands' });
    rig.frame(2);
    expect(prompt()).toContain('E — set down the hammer');
  });

  it('a tree that is met without an axe says where one hangs', () => {
    open();
    Object.assign(rig.player, { x: 1.4, z: 3.4 });
    rig.walkTo(0.9, 11.6);
    rig.use('tree:larch');
    expect(rig.said.at(-1)).toBe('That wants an axe. One hangs in the smithy, on the wall by the door.');
  });
});

describe('kindling', () => {
  it('flames at once, burns down in a minute and a half, and is not there without a flint', () => {
    expect([-Infinity, -1, 0].map(kindling01)).toEqual([0, 0, 0]);
    expect(kindling01(Infinity)).toBe(0);
    expect(kindling01(1)).toBeGreaterThan(0.4);
    expect([2, 20, 40].map(kindling01)).toEqual([1, 1, 1]);
    expect(kindling01(65)).toBeCloseTo(0.5, 1);
    expect(kindling01(90)).toBe(0);
  });

  it('burns down in play, not behind the title card', () => {
    rig = openJourney();
    rig.clearHearth();
    const shown = vi.spyOn(rig.world, 'update');
    const flame = () => shown.mock.lastCall![1].kindling01!;
    rig.use('hearth');
    rig.seconds(10);
    expect(flame()).toBe(1);
    rig.frame(20 * 120, false);
    rig.seconds(1);
    expect(flame()).toBe(1);
    rig.seconds(85);
    expect(flame()).toBe(0);
    shown.mockRestore();
    rig.close();
  });

  it('lights the room more than embers do, and more than the bellows', () => {
    const power = (bedK: number, air: number, kindling: number) => {
      const lights = createFireLights(new Object3D());
      let sum = 0;
      for (let i = 1; i <= 120; i++) sum += lights.update(1 / 60, i / 60, 1, bedK, air, kindling).power;
      return sum / 120;
    };
    expect(power(950, 0, 1)).toBeGreaterThan(4 * power(950, 0, 0));
    expect(power(950, 0, 1)).toBeGreaterThan(power(1400, 0.8, 0));
  });
});
