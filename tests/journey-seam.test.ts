/** What an area may count on from the Journey around it, with two areas that do more than their stubs. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedPart } from '../src/contracts/journey';
import type { AreaHost, CreateArea } from '../src/core/areas/area';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

const smelting = vi.hoisted(() => ({ host: null as AreaHost | null, part: null as SavedPart | null }));
const mine = vi.hoisted(() => ({ part: undefined as SavedPart | undefined, from: undefined as SavedPart | undefined }));
vi.mock('../src/core/smelting', () => ({
  createSmelting: ((host) => {
    smelting.host = host;
    return { id: 'smelting', fixtures: () => [], update() {}, save: () => smelting.part };
  }) satisfies CreateArea,
}));
vi.mock('../src/core/mine', async (actual) => {
  const { createMine } = await actual<typeof import('../src/core/mine')>();
  return {
    createMine: ((host, from) => {
      mine.from = from;
      return Object.assign(createMine(host), mine.part && { save: () => mine.part! });
    }) satisfies CreateArea,
  };
});

let rig: JourneyRig;
beforeEach(() => {
  smelting.part = { version: 1, data: { charcoalKg: 3 } };
  mine.part = undefined;
});
afterEach(() => rig.close());

describe('an area', () => {
  it('makes the save wait while its worker is behind', async () => {
    rig = openJourney();
    smelting.part = null;
    await expect(rig.leaveAndSave()).rejects.toThrow('not saved');
    smelting.part = { version: 1, data: { charcoalKg: 4 } };
    expect((await rig.leaveAndSave()).parts.smelting).toEqual(smelting.part);
  });

  it('has a part of its own in the save, the mine too', async () => {
    mine.part = { version: 1, data: { wedgeIn: 7 } };
    rig = openJourney();
    const saved = await rig.leaveAndSave();
    rig.close();
    rig = openJourney({ saved });
    expect(mine.from).toEqual(mine.part);
  });

  it('can read the fire, with or without a bar in it', () => {
    rig = openJourney();
    const fire = () => smelting.host!.forge.fire();
    expect(fire()).toMatchObject({ lit: false });
    rig.use('hearth');
    rig.seconds(20);
    expect(rig.journey.live()).toBeNull();
    expect(fire().lit).toBe(true);
    const embersK = fire().bedK;
    rig.standAt('bellows');
    for (let i = 0; i < 10; i++) {
      rig.swing(0.3);
      rig.seconds(1);
    }
    expect(fire().bedK, 'blown').toBeGreaterThan(embersK + 50);
  });
});

it('the anvil tells what happened there, as the areas do', () => {
  rig = openJourney();
  rig.journey.happen({ type: 'parted', item: 2 });
  smelting.host!.happen({ type: 'mortarFailed' });
  expect(rig.state().happened).toEqual(['parted', 'mortarFailed']);
});

it('the rock hears where the player is only while it is awake, and how tall they stand', () => {
  rig = openJourney();
  const send = vi.spyOn(rig.rock, 'send');
  const told = () => send.mock.calls.flatMap(([command]) => (command.type === 'player' ? [command] : []));
  rig.walkTo(1.4, 1.9);
  expect(told()).toEqual([]);
  // The lamp is a thing that is taken along.
  rig.use(`item:${rig.journey.items.all().find((item) => item.kind === 'thing' && item.thing === 'lamp')!.id}`);
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7]] as const) rig.walkTo(x, z);
  expect(told().at(-1)).toMatchObject({ heightM: 1.75, lampLit: true });
  expect(told().at(-1)!.at[0]).toBeCloseTo(rig.player.x, 0);
});
