/** What an area may count on from the Journey around it, with two areas that do more than their stubs. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedPart } from '../src/contracts/journey';
import { BILLET } from '../src/contracts/constants';
import type { PieceItem } from '../src/contracts/item';
import type { AreaHost, BuildingArea, CreateArea } from '../src/core/areas/area';
import { reading } from '../src/core/journey/pieces';
import { fit } from '../src/forge/patterns';
import { called, nameFor } from '../src/game/tools/edge';
import { createPhases, PHASE_FIELDS } from '../src/sim/phases';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { asItem, make, STEEL } from './helpers/madePieces';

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

/** The workshop with its pegs up: a holder that takes a blade and nothing else. */
vi.mock('../src/core/building', async (actual) => {
  const { createBuilding } = await actual<typeof import('../src/core/building')>();
  return {
    createBuilding: ((host) => {
      const area = createBuilding(host);
      const ruin = area.provides();
      const pegs = { id: 'pegs', name: 'Pegs', place: 'smithy' as const, takes: ['blade' as const], maxKg: 3, slots: [{ x: 1.2, y: 2, z: -1.8, yaw: 0, roll: 0 }] };
      const provides = { ...ruin, holders: [...ruin.holders, pegs] };
      return { ...area, provides: () => provides };
    }) satisfies CreateArea<BuildingArea>,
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

describe('a blade hung straight from the tongs', () => {
  const PEGS = { at: 'holder', holder: 'pegs', slot: 0 } as const;
  const knife = (name: string, hv?: number, c = STEEL.c) => {
    const made = make({ name, lengthM: 0.35, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.02, 0.004]], iron: { ...STEEL, c }, bevelRad: 0.5, ...(hv ? { hv } : {}), origin: { ore: 'hematite', smelt: 3 } });
    made.piece.status.worked = true;
    made.piece.guide = 'Knife';
    return made;
  };
  const inTongs = (made: ReturnType<typeof knife>) => {
    const put = rig.journey.items.add({ ...made, where: { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 1, yaw: 0 } } }, 'gift');
    if (!put.ok) throw new Error(put.why);
    expect(smelting.host!.forge.take(put.id).ok).toBe(true);
    rig.frame(2);
    return put.id;
  };
  const hang = () => {
    expect(smelting.host!.forge.putAway(PEGS)).toMatchObject({ ok: true });
    rig.frame(2);
  };

  it('is judged by the name it has earned at the anvil', () => {
    rig = openJourney();
    const id = inTongs(knife('Bar', 640));
    hang();
    expect(rig.journey.items.get(id)).toMatchObject({ name: 'Knife' });
    expect(rig.said.join(' ')).not.toContain('The pegs are set for a blade');
    expect(rig.state().ended).toBe(true);
  });

  it('is judged as hard as the water left it, not as it was when it went to the fire', () => {
    rig = openJourney();
    // Of steel that water does not crack.
    const hot = knife('Knife', undefined, 0.4);
    const phases = createPhases(BILLET.stations, 0.4);
    phases.austenite.fill(1);
    phases.peakAustenite.fill(1);
    hot.rest.phases = Object.fromEntries(PHASE_FIELDS.map((key) => [key, Float32Array.from(phases[key])])) as never;
    hot.rest.bar.surfaceK.fill(1130);
    hot.rest.bar.coreK.fill(1130);
    const id = inTongs(hot);
    rig.use('tub');
    rig.seconds(20);
    rig.use('tub');
    hang();
    expect((rig.journey.items.get(id) as PieceItem).rest.phases!.martensite[30]).toBeGreaterThan(0.8);
    expect(rig.said.join(' ')).not.toContain('has not been hardened');
    expect(rig.state().ended).toBe(true);
  });

  it('that is none says why it is not the one', () => {
    rig = openJourney();
    inTongs(knife('Knife'));
    hang();
    expect(rig.said.at(-1)).toContain('It has not been hardened');
    expect(rig.state().ended).toBe(false);
  });
});

describe('a pin parted from its bar', () => {
  /** Roughly forged: under the guide it was parted by it is a pin, and by its own shape a bit of bar. */
  const pin = () => {
    const made = make({ name: 'Pin', lengthM: 0.16, outline: [[0, 0.024, 0.024], [1, 0.021, 0.021]] });
    made.piece.status.worked = true;
    made.piece.guide = 'Pin';
    made.record.blows = 20;
    const { id: _id, ...item } = asItem(made);
    expect(called(nameFor(reading(item)), 'Pin', fit(item.piece.shape, 'Pin'))).toBe('Bar');
    const put = rig.journey.items.add({ ...item, where: { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 1, yaw: 0 } } }, 'gift');
    if (!put.ok) throw new Error(put.why);
    return put.id;
  };
  const get = (id: number) => rig.journey.items.get(id) as PieceItem;
  const throughTheForge = (id: number) => {
    expect(smelting.host!.forge.take(id).ok).toBe(true);
    rig.frame(2);
    expect(smelting.host!.forge.putAway({ at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 1, yaw: 0 } }).ok).toBe(true);
    rig.frame(2);
  };
  const pages = async () => (((await rig.leaveAndSave()).parts.journey!.data as { made: { id: number; name: string; nth: number }[] }).made).map(({ id, name, nth }) => ({ id, name, nth }));

  it('is one in the ledger as it falls, and stays one until somebody strikes it again', async () => {
    rig = openJourney();
    const id = pin(), second = pin();
    expect(await pages()).toEqual([{ id, name: 'Pin', nth: 1 }, { id: second, name: 'Pin', nth: 2 }]);
    throughTheForge(id);
    expect(get(id).name).toBe('Pin');
    const saved = await rig.leaveAndSave();
    rig.close();
    rig = openJourney({ saved });
    throughTheForge(id);
    expect(get(id).name, 'after a reload').toBe('Pin');
    rig.journey.items.change(id, { record: { ...get(id).record, blows: 25 } });
    throughTheForge(id);
    expect(get(id).name).toBe('Bar');
    expect(await pages()).toEqual([{ id: second, name: 'Pin', nth: 2 }]);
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
  for (const [x, z] of [[1.4, 3.6], [8.4, 7]] as const) rig.walkTo(x, z);
  expect(told().at(-1)).toMatchObject({ heightM: 1.75, lampLit: true });
  expect(told().at(-1)!.at[0]).toBeCloseTo(rig.player.x, 0);
});
