/** The smelter's work by hand, in a Journey without a browser: from ore and wood to a bar on the anvil. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINISHED_HEARTH, RUINED_HEARTH } from '../src/contracts/building';
import { STEELS } from '../src/contracts/constants';
import type { BloomItem, HeapItem, NewItem, PieceItem } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import { STUFF } from '../src/contracts/stuff';
import { thicknessM } from '../src/core/smelting/fires';
import { burning, hearthCurve } from '../src/game/building/hearth';
import { foldLump, freshDetail, LUMP, lumpOf, type LumpDetail } from '../src/smelt/bloom';
import { CLAMP, newClamp } from '../src/smelt/clamp';
import { newPit, ROAST } from '../src/smelt/roast';
import { newShaft, noSlag, SHAFT, stack01 } from '../src/smelt/shaft';
import { BOX, newBox } from '../src/smelt/steeling';
import { weldHeat, weldWords } from '../src/smelt/signs';
import type { SmeltState } from '../src/smelt/types';
import { ROOM } from '../src/world/layout';
import { STUMP_TOP_M } from '../src/world/smelting/units';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { DRESSED, PLACES } from './helpers/smeltingYard';
import { createStubRenderer } from './helpers/stubRenderer';

vi.setConfig({ testTimeout: 120_000 });
const workshop = vi.hoisted(() => ({ finished: false, broken: false, busy: false }));
vi.mock('../src/smelt/clamp', async (load) => {
  const real = await load<typeof import('../src/smelt/clamp')>();
  return { ...real, tickClamp: (clamp: never) => {
    if (workshop.broken) throw new Error('broken by the test');
    real.tickClamp(clamp);
  } };
});
vi.mock('../src/core/smelting/client', async (load) => {
  const real = await load<typeof import('../src/core/smelting/client')>();
  return { ...real, createSmeltClient: (...args: Parameters<typeof real.createSmeltClient>) => {
    const client = real.createSmeltClient(...args);
    // In the game a command takes a frame or two to be heard; the rig's worker has always answered by the next.
    return { ...client, settled: () => !workshop.busy && client.settled() };
  } };
});
const sounds = vi.hoisted(() => [] as [string, unknown][]);
// The stage these tests give is an empty one, and only the smelter's sounds are listened to.
vi.mock('../src/audio/workshop', async (load) => ({ ...(await load<typeof import('../src/audio/workshop')>()), createWorkshopSound: () => ({ play() {}, around() {} }) }));
vi.mock('../src/audio/mine', () => ({ createMineSound: () => ({ play() {}, set() {} }) }));
vi.mock('../src/audio/smelting', () => ({ createSmeltSound: () => new Proxy({}, { get: (_, key: string) => (value: unknown) => void sounds.push([key, value]) }) }));
vi.mock('../src/core/building', async (load) => {
  const { withUnits } = await import('./helpers/smeltingYard');
  const real = await load<typeof import('../src/core/building')>();
  return { createBuilding: (...args: never) => withUnits(real.createBuilding as never, workshop.finished ? { chimneyM: 4.5, hearth: FINISHED_HEARTH } : {})(...(args as unknown as [never, never])) };
});

let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0], finished = false) => {
  workshop.finished = finished;
  rig = openJourney(options);
};
afterEach(() => rig.close());
/** Again, from a save in which the fires stand like this. */
const openWith = async (fires: Partial<SmeltState>, finished = false) => {
  open(undefined, finished);
  const saved = await rig.leaveAndSave();
  rig.close();
  Object.assign((saved.parts.smelting!.data as { core: { data: SmeltState } }).core.data, structuredClone(fires));
  open({ saved }, finished);
};

const items = () => rig.journey.items;
const smelting = () => (rig.state().smelting ?? {}) as SmeltState & { works: string[]; lumps: { id: number; nowK: number; solid01: number; detail: LumpDetail | null }[] };
const floor = (x: number, z: number) => ({ at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } }) as const;
const give = (item: NewItem) => {
  const added = items().add(item, 'gift');
  if (!added.ok) throw new Error(added.why);
  return added.id;
};
const heap = (stuff: string, massKg: number, x: number, z: number, over: Partial<HeapItem> = {}) =>
  give({ kind: 'heap', stuff, massKg, ...(STUFF[stuff]!.ore ? { ore: { ...STUFF[stuff]!.ore! } } : {}), ...over, where: floor(x, z) } as NewItem);
/** Without the salvage a Journey begins with, but for what the smelter needs: a test lays the rest there itself. */
const bareYard = () => {
  for (const item of [...items().all()]) {
    if (item.kind === 'thing' || (item.kind === 'heap' && !['cordwood', 'charcoal'].includes(item.stuff))) items().remove(item.id, 'lost');
  }
};
const heaps = (stuff: string) => items().all().filter((item): item is HeapItem => item.kind === 'heap' && item.stuff === stuff);
const kg = (stuff: string) => heaps(stuff).reduce((sum, one) => sum + one.massKg, 0);
const bloom = () => items().all().find((item): item is BloomItem => item.kind === 'bloom');
const prompt = () => String(rig.hud.setPrompt ?? '');
const balance = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  return { held: items().all().reduce((all, item) => all + items().massKg(item), 0), owed: sum(came) - sum(out) };
};
const happened = () => rig.state().happened as Happening['type'][];
const said = () => rig.said.join(' ');
/** What the hands hold is laid down there. */
const drop = (x: number, z: number) => {
  items().move(items().inHands()!.id, floor(x, z));
  rig.frame(2);
};
const night = () => {
  rig.use('cot');
  rig.seconds(1);
};
/** Out of the door, past what stands in the yard. */
const outside = () => {
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6]] as const) expect(rig.walkTo(x, z)).toBe(true);
};

/** Works the furnace as its flame, its slag and its stack ask, until the ore is through, and breaks it open. */
function burn(oreKg = 20) {
  const shaft = () => smelting().shafts.bloomery;
  let beat = 0, charged = 0, turn = 0;
  const step = (blow: boolean) => {
    beat += 0.05;
    rig.left(blow && beat % 1.1 < 0.35);
    rig.frame();
  };
  rig.standAt('smelt:bloomery');
  rig.press('KeyE');
  expect(rig.state().work).toBe('furnace');
  for (let i = 0; i < 2; i++) rig.right(true);
  rig.right(false);
  rig.frame(3);
  rig.press('KeyF');
  // A small fire until the clay is pale.
  for (let i = 0; i < 1600 && (i < 20 || shaft()!.wet01 > 0.2); i++) {
    step(beat % 4.4 < 1.1);
    if (i % 100 === 99 && shaft()!.cells.coal[0]! < 0.8) rig.right(true);
    rig.right(false);
  }
  expect(shaft()!.cracked01).toBe(0);
  const began = rig.journey.hoursNow();
  for (let i = 0; i < 12000; i++) {
    const now = shaft()!;
    step(true);
    if (now.slag.kg > SHAFT.gurgleKg && i % 40 === 0) rig.press('KeyF');
    const hot = now.tempK[0]! > 1350 || charged > 0;
    if (i % 20 === 0 && stack01(now) < 0.99 && (charged < oreKg - 0.01)) {
      if (hot && turn++ % 2 === 1) {
        const before = kg('hematite');
        rig.press('KeyR');
        charged += before - kg('hematite');
      } else rig.right(true);
      rig.right(false);
    }
    const left = now.cells.oxide.reduce((a, b) => a + b, 0) + now.cells.iron.reduce((a, b) => a + b, 0);
    if (charged >= oreKg - 0.01 && left < 0.6) break;
  }
  rig.left(false);
  rig.hold('KeyG');
  rig.seconds(1.4);
  rig.hold();
  rig.frame(3);
  return { minutes: (rig.journey.hoursNow() - began) * 6 };
}
/** Tapped shut, then hit harder, turned after every third blow, and beaten out long. */
function beat(until: (lump: ReturnType<typeof lumpOf>) => boolean, mostBlows = 80) {
  let blows = 0;
  const lump = () => lumpOf(bloom()!);
  while (!until(lump()) && blows < mostBlows) {
    const { solid01 } = lump();
    rig.swing(solid01 < 0.6 ? 0.2 : solid01 < 0.75 ? 0.35 : 0.6);
    rig.seconds(0.3);
    if (++blows % 3 === 0) rig.right(true);
    rig.right(false);
  }
  return blows;
}

describe('the clamp', () => {
  it('is lit, patched and closed by its smoke, and gives about 60 kg, after which its ground is free', () => {
    open();
    outside();
    rig.standAt('smelt:clamp');
    expect(prompt()).toContain('drop embers');
    rig.press('KeyE');
    rig.seconds(3);
    expect(prompt()).toContain('Thick white smoke');
    rig.use('cot');
    rig.seconds(2);
    outside();
    rig.standAt('smelt:clamp');
    expect(prompt()).toContain('Yellow-grey smoke');
    const cracked = () => rig.journey.fixtures('smithy').filter((one) => one.id.includes('crack') && one.prompt());
    expect(cracked().length).toBeGreaterThan(0);
    for (const { id } of cracked()) rig.use(id);
    expect(cracked()).toHaveLength(0);
    rig.use('cot');
    rig.seconds(2);
    outside();
    rig.standAt('smelt:clamp');
    expect(prompt()).toContain('Thin blue smoke');
    rig.press('KeyE');
    rig.frame(3);
    expect(prompt()).toContain('still hot');
    rig.use('cot');
    const had = kg('charcoal');
    outside();
    rig.use('smelt:clamp');
    rig.frame(3);
    expect(kg('charcoal') - had).toBeGreaterThan(48);
    expect(happened()).toContain('clampOpened');
    expect(smelting().works).not.toContain('clamp');
    expect(rig.walkTo(-1.4, 10.6)).toBe(true);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });
  it('a second tap of E after lighting costs nothing: the clamp can be lit again, and the pit gives its wood back', () => {
    open();
    const twice = () => {
      rig.press('KeyE');
      rig.seconds(0.2);
      rig.press('KeyE');
      rig.frame(2);
    };
    outside();
    rig.standAt('smelt:clamp');
    twice();
    expect(smelting().clamps.clamp).toMatchObject({ phase: 'laid', woodKg: 240 });
    expect(said()).toContain('can be lit again');
    expect(prompt()).toContain('drop embers');
    rig.press('KeyE');
    rig.seconds(1);
    expect(smelting().clamps.clamp!.phase).toBe('burning');

    const [x, z] = PLACES.roastPit;
    const stone = heap('limestone', 20, x + 1.6, z + 1.4), wood = kg('cordwood');
    rig.use(`item:${stone}`);
    rig.use('smelt:roastPit');
    rig.use(`item:${heaps('cordwood')[0]!.id}`);
    for (let i = 0; i < 4; i++) rig.use('smelt:roastPit');
    drop(0.4, 5.4);
    rig.standAt('smelt:roastPit');
    expect(prompt()).toContain('light it');
    twice();
    expect(smelting().pits.roastPit).toMatchObject({ lit: false, load: null });
    expect(kg('limestone')).toBeCloseTo(20, 6);
    expect(kg('cordwood')).toBeGreaterThan(wood - 1);
  });
});

describe('dressing ore', () => {
  it('is broken and sorted on the stone, washed in the stream and roasted, and each shows in the heap', () => {
    open();
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    const [x, z] = PLACES.dressingStone;
    const ore = heap('magnetite', 12, x - 0.9, z - 1.2);
    outside();
    rig.use(`item:${ore}`);
    rig.use('smelt:dressingStone');
    expect(rig.state().work).toBe('dress');
    expect(items().inHands()).toBeNull();
    for (let spread = 0; spread < 4 && rig.state().work; spread++) {
      for (let i = 0; i < 12; i++) {
        const lump = pieces().find((one) => one.is === 'lump');
        if (!lump) break;
        rig.lookAt(...lump.at);
        rig.swing(0.4);
        rig.frame(8);
      }
      for (let i = 0; i < 20; i++) {
        const waste = pieces().find((one) => one.is === 'pale' || one.is === 'brass');
        if (!waste) break;
        rig.lookAt(...waste.at);
        rig.right(true);
        rig.right(false);
      }
      rig.press('KeyF');
    }
    expect(rig.state().work).toBeNull();
    const sorted = heaps('magnetite')[0]!;
    expect(sorted.ore!.size01).toBeLessThan(0.53);
    expect((sorted.ore!.silica * sorted.massKg) / (12 * STUFF.magnetite!.ore!.silica)).toBeLessThan(0.85);
    expect((sorted.ore!.s * sorted.massKg) / (12 * STUFF.magnetite!.ore!.s)).toBeLessThan(0.75);
    expect(kg('rubble')).toBeCloseTo(12 - sorted.massKg, 6);

    rig.use(`item:${sorted.id}`);
    for (const [wx, wz] of [[1.4, 7.2], [1.4, 13.2], [2.4, 13.2]] as const) expect(rig.walkTo(wx, wz), `to ${wx}, ${wz}`).toBe(true);
    rig.lookAt(2.4, 0, 14.3);
    expect(prompt()).toContain('wash the magnetite');
    rig.press('KeyE');
    for (let i = 0; i < 900 && !prompt().includes('clear'); i++) {
      rig.left(Number(rig.hud.setCharge ?? 0) < 0.7);
      rig.frame();
    }
    rig.left(false);
    rig.press('KeyE');
    const clean = items().inHands() as HeapItem;
    expect(clean.ore).toMatchObject({ washed: true });
    expect(clean.ore!.fe).toBeGreaterThan(sorted.ore!.fe);

    rig.use('smelt:roastPit');
    expect(items().inHands()).toBeNull();
    const wood = heaps('cordwood')[0]!;
    rig.use(`item:${wood.id}`);
    for (let i = 0; i < 3; i++) rig.use('smelt:roastPit');
    for (const wz of [8.8, 5.6]) expect(rig.walkTo(1.4, wz)).toBe(true);
    Object.assign(rig.player, { yaw: 0.6, pitch: -0.4 });
    rig.frame();
    rig.press('KeyE');
    rig.use('smelt:roastPit');
    const seen = new Set<string>();
    for (let s = 0; s < 420 && !prompt().includes('Clear shimmer'); s += 5) {
      rig.seconds(5);
      seen.add(prompt().split(',')[0]!);
      if (s === 150) {
        rig.use(`item:${heaps('cordwood').sort((a, b) => a.massKg - b.massKg)[0]!.id}`);
        rig.use('smelt:roastPit');
        items().move(items().inHands()!.id, floor(1.4, 5));
        rig.standAt('smelt:roastPit');
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(['A sharp yellow-blue haze', 'Clear shimmer over it']));
    rig.press('KeyE');
    rig.frame(3);
    const roasted = heaps('magnetite')[0]!;
    expect((roasted.ore!.s * roasted.massKg) / (clean.ore!.s * clean.massKg)).toBeLessThan(0.41);
    expect(happened()).toContain('roasted');
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });
  it('shows every lump left on the stone, also when what is laid out is little', () => {
    open();
    const [x, z] = PLACES.dressingStone;
    heap('hematite', 30, x - 0.9, z - 1.2, { ore: { ...STUFF.hematite!.ore!, size01: 0.52 } });
    outside();
    rig.use('smelt:dressingStone');
    for (let left = 3; left > 0; left--) {
      const lump = pieces().filter(({ is }) => is === 'lump').find(({ at }) => {
        rig.lookAt(...at);
        rig.frame();
        return prompt().startsWith('A lump of ore');
      });
      expect(lump, `with ${left} on the stone`).toBeDefined();
      rig.swing(0.4);
      rig.frame(8);
    }
    rig.press('KeyF');
    expect(said()).toContain('It is all broken small.');
  });
});

describe('a press of E while the core has a command to hear', () => {
  it('is done as soon as it has, or forgotten after half a second', () => {
    open();
    outside();
    rig.standAt('smelt:clamp');
    const during = (s: number) => {
      workshop.busy = true;
      rig.press('KeyE');
      rig.seconds(s);
      const { phase } = smelting().clamps.clamp ?? { phase: 'laid' };
      workshop.busy = false;
      rig.frame(3);
      return [phase, smelting().clamps.clamp?.phase ?? 'laid'];
    };
    expect(during(0.7)).toEqual(['laid', 'laid']);
    expect(during(0.1)).toEqual(['laid', 'burning']);
  });
});

describe('ore spoiled at the stone and in the stream', () => {
  it('a heap thrown out piece by piece is gone, and there is as much rubble as there was ore', () => {
    open();
    const [x, z] = PLACES.dressingStone;
    outside();
    for (const massKg of [5, 13]) {
      const had = kg('rubble');
      heap('hematite', massKg, x - 0.9, z - 1.2);
      rig.use('smelt:dressingStone');
      expect(rig.state().work).toBe('dress');
      for (let round = 0; round < 4 && rig.state().work; round++) {
        for (let i = 0; i < 6 && pieces().length > 0; i++) {
          rig.lookAt(...pieces()[0]!.at);
          rig.right(true);
          rig.right(false);
        }
        expect(pieces()).toHaveLength(0);
        rig.press(massKg === 5 ? 'KeyE' : 'KeyF');
      }
      expect(rig.state().work).toBeNull();
      expect(heaps('hematite')).toHaveLength(0);
      expect(kg('rubble') - had).toBeCloseTo(massKg, 6);
    }
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });
  it('the stream takes no lumps, gives back ore lifted out too soon as it was, and is silent while the game is paused', () => {
    open();
    Object.assign(rig.host, { audio: new Proxy(rig.host.audio, { get: (real, key) => (key === 'stage' ? () => ({}) : real[key as never]) }) });
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    const ore = give({ kind: 'heap', stuff: 'hematite', massKg: 20, ore: { ...STUFF.hematite!.ore! }, where: { at: 'hands' } });
    Object.assign(rig.player, { x: 2.4, z: 13.2 });
    rig.lookAt(2.4, 0, 14.3);
    expect(prompt()).toContain('Break it small');
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();

    items().change(ore, { ore: { ...STUFF.hematite!.ore!, size01: 0.5 } });
    rig.frame(2);
    const before = items().get(ore) as HeapItem;
    const swirl = (until: string) => {
      rig.press('KeyE');
      expect(rig.state().work).toBe('wash');
      for (let i = 0; i < 900 && !prompt().includes(until); i++) {
        rig.left(Number(rig.hud.setCharge ?? 0) < 0.7);
        rig.frame();
      }
    };
    for (let dip = 0; dip < 3; dip++) {
      swirl('cloudy');
      rig.left(false);
      rig.press('KeyE');
    }
    expect(said()).toContain('the clay is still in it');
    expect(items().get(ore)).toEqual(before);
    swirl('cloudy');
    expect(sounds.filter(([key]) => key === 'wash').at(-1)![1]).toBeGreaterThan(0.2);
    rig.frame(1, false);
    expect(sounds.filter(([key]) => key === 'wash').at(-1)![1]).toBe(0);
  });
});
/** The pieces on the stone and where they are in the world. */
function pieces(): { is: string; at: [number, number, number] }[] {
  const out: { is: string; at: [number, number, number] }[] = [];
  const spread = (rig.state().smelting as { stone?: { id: number; is: string }[] }).stone ?? [];
  rig.place().scene.traverse((part) => {
    const one = spread.find((piece) => piece.id === part.userData.piece);
    if (one) {
      const { elements } = part.matrixWorld;
      out.push({ is: one.is, at: [elements[12]!, elements[13]!, elements[14]!] });
    }
  });
  return out;
}

describe('from ore to a bar on the anvil', () => {
  it('in the ruin: a burn, one good working on the stump, bars, and one of them on the anvil with its make-up', () => {
    open();
    const [x, z] = PLACES.bloomery;
    heap('hematite', 20, x - 0.95, z - 1.25, { ore: { ...DRESSED } });
    heap('charcoal', 70, x - 1.25, z - 0.25);
    outside();
    const { minutes } = burn();
    expect(minutes).toBeGreaterThan(3);
    expect(minutes).toBeLessThan(7);
    expect(happened()).toContain('smelted');
    const fresh = items().inHands() as BloomItem;
    expect(fresh.kind).toBe('bloom');
    expect(fresh.massKg).toBeGreaterThan(5.5);
    expect(fresh.massKg).toBeLessThan(8.5);
    expect(fresh.origin).toEqual({ ore: 'hematite', smelt: 1 });
    expect(kg('slag')).toBeGreaterThan(5);
    expect(rig.said.join(' ')).toContain('Slag gurgles');

    // Carried round to the stump while it is hot.
    for (const [wx, wz] of [[1.4, 11.8], [1.4, 9.6]] as const) expect(rig.walkTo(wx, wz)).toBe(true);
    rig.use('smelt:stump');
    expect(rig.state().work).toBe('stump');
    expect(smelting().lumps[0]!.nowK).toBeGreaterThan(1380);
    const blows = beat(({ solid01, detail }) => solid01 >= LUMP.block01 && detail.drawn01 >= 1);
    expect(blows).toBeLessThan(60);
    const long = bloom()!;
    expect(long.iron.slag).toBeLessThan(12);
    rig.press('KeyG');
    rig.frame(2);
    expect(bloom()).toBeUndefined();
    const bars = items().all().filter((item): item is PieceItem => item.kind === 'piece' && item.piece.origin?.smelt === 1);
    expect(bars.length).toBeGreaterThanOrEqual(2);
    const bar = bars[0]!;
    expect(bar.piece.composition).toEqual(long.iron);
    expect(bar.piece.origin).toEqual({ ore: 'hematite', smelt: 1 });
    expect(items().massKg(bar)).toBeCloseTo(1.36, 1);
    expect(balance().held).toBeCloseTo(balance().owed, 4);

    rig.use(`item:${bar.id}`);
    if (rig.state().location !== 'held') rig.use('anvil');
    rig.use('anvil');
    expect(rig.state()).toMatchObject({ live: bar.id, location: 'anvil' });
  });
});

describe('a furnace that went wrong', () => {
  const hot = (k: number, over = {}) => ({ ...newShaft(), lit: true, wet01: 0, tempK: newShaft().tempK.map(() => k), cells: { ...newShaft().cells, coal: newShaft().cells.coal.map(() => 1.4) }, ...over });
  const breakItOpen = () => {
    rig.hold('KeyG');
    rig.seconds(1.4);
    rig.hold();
    rig.frame(3);
  };
  it('is not blown after a load, however hard it was blown when the game was saved', async () => {
    await openWith({ shafts: { bloomery: hot(1450, { blow01: 0.8 }) } });
    rig.seconds(0.2);
    expect(smelting().shafts.bloomery!.blow01).toBe(0);
    const coal = () => smelting().shafts.bloomery!.cells.coal.reduce((a, b) => a + b);
    const had = coal();
    rig.seconds(30);
    expect(had - coal()).toBeLessThan(3);
  });
  it('names what stiffens the slag: the cold of the hearth, or the lime', async () => {
    const slag = { ...noSlag(), kg: 4, fe: 1.6, silica: 0.5 };
    for (const [tempK, limeKg, words] of [[1330, 0, 'too cold'], [1450, 2.5, 'too much lime']] as const) {
      await openWith({ shafts: { bloomery: hot(tempK, { slag: { ...slag, lime: limeKg } }) } });
      rig.use('smelt:bloomery');
      rig.press('KeyF');
      rig.frame(2);
      expect(kg('slag')).toBeGreaterThan(0.3);
      expect(said()).toContain(words);
      rig.close();
    }
    open();
  });
  it('broken open the next morning, the bloom is black and cold, and nobody is told to hurry', async () => {
    const bloom = { fe: 4.8, c: 0.006, s: 0.0003, p: 0.001, dense: 4.5, slag: { ...noSlag(), kg: 1.6, fe: 0.8, silica: 0.4 } };
    await openWith({ shafts: { bloomery: { ...newShaft(), wet01: 0, bloom, metFe: 9, goodFe: 9, ore: { stuff: 'hematite', kg: 20 }, tapped: true } } });
    rig.standAt('smelt:bloomery');
    expect(prompt()).toContain('something in the hearth');
    rig.press('KeyE');
    breakItOpen();
    expect(items().inHands()).toMatchObject({ kind: 'bloom', tempK: 293 });
    expect(said()).toContain('black and cold');
    expect(said()).not.toContain('glowing');
  });
  it('choked with limestone, it is broken open and charged again, and it was no smelt', () => {
    open();
    const [x, z] = PLACES.bloomery;
    heap('limestone', 14, x - 1.75, z - 1);
    heap('charcoal', 40, x - 1.25, z - 0.25);
    const had = [kg('limestone'), kg('charcoal')];
    outside();
    rig.use('smelt:bloomery');
    for (let i = 0; i < 8; i++) rig.press('KeyT');
    for (let i = 0; i < 20; i++) rig.right(true);
    rig.right(false);
    rig.press('KeyF');
    rig.frame(2);
    expect(smelting().shafts.bloomery!.lit).toBe(false);
    expect(said()).toContain('Break it open');
    breakItOpen();
    expect(smelting().shafts.bloomery!.breast).toBe('open');
    expect(kg('limestone')).toBeCloseTo(had[0]!, 6);
    expect(kg('charcoal')).toBeCloseTo(had[1]!, 6);
    expect(happened()).not.toContain('smelted');
    heap('clay', 8, x + 1.2, z - 1.1);
    rig.use('smelt:bloomery');
    expect(smelting().shafts.bloomery!.breast).toBe('closed');
  });
});

describe('welding heat', () => {
  const block = (): NewItem & { kind: 'bloom' } => ({
    kind: 'bloom', massKg: 4.4, iron: { c: 0.12, s: 0.01, p: 0.03, slag: 7 }, origin: { ore: 'hematite', smelt: 1 }, solid01: 0.93, tempK: 1000, atH: rig.journey.hoursNow(),
    detail: { side: 0, run: 0, drawn01: 1, seam: null, flaw01: 0 }, where: floor(1.4, 1.6),
  });
  const intoCoals = () => {
    rig.use(`item:${bloom()!.id}`);
    rig.use('smelt:coals');
    expect(items().inHands()).toBeNull();
  };
  const pump = (untilK: number, mostS = 200) => {
    rig.standAt('bellows');
    for (let s = 0; s < mostS && smelting().lumps[0]!.nowK < untilK; s += 1.1) {
      rig.swing(0.3);
      rig.seconds(0.75);
    }
    return smelting().lumps[0]!.nowK;
  };
  const light = () => {
    rig.clearHearth();
    rig.use('hearth');
    rig.seconds(2);
  };
  const toStump = () => {
    rig.use(`item:${bloom()!.id}`);
    rig.use('smelt:stump');
  };

  // The sim takes the masonry's curve from track A's work on; until then every hearth is the finished one.
  it('in the finished hearth a block is folded, sanded, brought to welding heat and welded into one piece', () => {
    open(undefined, true);
    give(block());
    const lay = kg('sand');
    heap('sand', 5, PLACES.stump[0] + 0.5, PLACES.stump[1] + 0.9);
    light();
    intoCoals();
    expect(pump(1330)).toBeGreaterThan(1300);
    toStump();
    rig.press('KeyF');
    expect(lumpOf(bloom()!).detail.seam).not.toBeNull();
    rig.press('KeyR');
    expect(lumpOf(bloom()!).detail.seam!.sand).toBe(true);
    expect(kg('sand') - lay).toBeCloseTo(4.8, 6);
    rig.press('KeyE');
    items().move(items().inHands()!.id, floor(1.4, 1.6));
    rig.frame(2);
    intoCoals();
    const hotK = pump(1545);
    expect(said()).toContain('it will weld now');
    expect(hotK).toBeGreaterThan(1500);
    expect(hotK).toBeLessThan(LUMP.burnsK);
    toStump();
    const before = bloom()!;
    // The middle, then left and right of it, then the ends.
    for (const [code, times] of [['KeyA', 0], ['KeyA', 1], ['KeyD', 2], ['KeyD', 1], ['KeyA', 4]] as const) {
      for (let i = 0; i < times; i++) rig.press(code);
      rig.swing(0.45);
    }
    rig.frame(4);
    const after = bloom()!;
    expect(after.origin.folds).toBe(1);
    expect(after.iron.slag / before.iron.slag).toBeGreaterThan(0.4);
    expect(after.iron.slag / before.iron.slag).toBeLessThan(0.6);
    expect(happened()).toContain('folded');
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  it('under a chimney of 3 m the slow stroke of a bar is said to bring no welding heat, and the ruin to have none', () => {
    const { peakK } = hearthCurve(3, 0.14);
    expect(weldWords(1425, 1436, peakK)).toContain('quicker beat');
    expect(weldWords(1425, 1520, peakK), 'still on its way').toBeNull();
    expect(weldWords(1535, 1560, peakK)).toContain('will weld now');
    expect(weldWords(940, 950, peakK), 'nobody blows').toBeNull();
    expect(weldWords(1310, 1330, RUINED_HEARTH.peakK)).toContain('taller chimney');
  });

  it('blames the charcoal, and not the masonry, where the fire has burnt down to ash or split wood', () => {
    for (const fuel of [{ charcoal: 0, cordwood: 0 }, { charcoal: 0, cordwood: 3 }]) {
      const { peakK } = burning(hearthCurve(4.5, 0.18), fuel);
      expect(weldHeat(peakK)).toContain('no charcoal');
      expect(weldHeat(peakK)).not.toContain('chimney');
      // The coals still glow for a while. That they have run out, the hearth says.
      expect(weldWords(1380, 1400, peakK)).toBeNull();
    }
  });

  it.each([['the ruin', false], ['a hearth that welds', true]])('a fold struck cold at the stump is told what %s can do about it', (_, built) => {
    open(undefined, built);
    const [x, z] = PLACES.stump;
    const { seam } = foldLump(lumpOf({ ...block(), id: 0 })).detail;
    give({ ...block(), tempK: 1350, detail: { ...freshDetail(), drawn01: 1, seam: { ...seam!, sand: true } }, where: { at: 'floor', place: 'smithy', pose: { x, y: STUMP_TOP_M, z, yaw: 0 } } });
    rig.frame(2);
    rig.use('smelt:stump');
    rig.swing(0.45);
    rig.frame(4);
    expect(said()).toContain('It only thuds.');
    expect(said().includes('It wants a taller chimney and a deeper firepot.')).toBe(!built);
    expect(said().includes('Blow at a quicker beat')).toBe(built);
  });

  it('a clean fold struck too cold is said to be too cold, and a black sponge not to close at all', () => {
    open(undefined, true);
    const [x, z] = PLACES.stump, onStump = { at: 'floor', place: 'smithy', pose: { x, y: STUMP_TOP_M, z, yaw: 0 } } as const;
    const { seam } = foldLump(lumpOf({ ...block(), id: 0 })).detail;
    const id = give({ ...block(), tempK: 1450, detail: { ...freshDetail(), drawn01: 1, seam: { ...seam!, sand: true } }, where: onStump });
    rig.use('smelt:stump');
    for (const [code, times] of [['KeyA', 0], ['KeyA', 1], ['KeyD', 2], ['KeyD', 1], ['KeyA', 4]] as const) {
      for (let i = 0; i < times; i++) rig.press(code);
      rig.swing(0.45);
    }
    rig.frame(4);
    expect(said()).toContain('springs open again. It was not hot enough');
    expect(said()).toContain('Blow at a quicker beat');
    expect(said()).not.toContain('clean');
    items().change(id, { solid01: 0.52, tempK: 700, atH: rig.journey.hoursNow(), detail: freshDetail() });
    rig.swing(0.05);
    rig.seconds(0.3);
    expect(said()).toContain('too cold to close');
    expect((items().get(id) as BloomItem).solid01).toBe(0.52);
  });
  it('left in the coals at the embers\' heat it is written down only now and then, here and in the mine, and keeps its heat when it is lifted', () => {
    open(undefined, true);
    const id = give({ ...block(), tempK: 900 });
    light();
    intoCoals();
    rig.seconds(150);
    let changes = 0;
    items().subscribe(({ type }) => void (changes += Number(type === 'changed')));
    rig.seconds(60);
    expect(changes).toBeLessThan(9);
    rig.host.go('mine', { x: 15, y: 0, z: 5, yaw: 0, pitch: 0 });
    rig.frame(2);
    expect(rig.state().place).toBe('mine');
    changes = 0;
    rig.seconds(60);
    expect(changes).toBeLessThan(9);
    rig.host.go('smithy', { x: 1.4, y: 0, z: 1.6, yaw: 0, pitch: 0 });
    rig.frame(2);
    // Just before it would be written down again.
    changes = 0;
    while (changes === 0) rig.frame();
    rig.seconds(8);
    const heat = () => smelting().lumps[0]!.nowK, before = heat();
    expect(before).toBeGreaterThan(940);
    items().move(id, { at: 'hands' });
    rig.frame();
    expect(heat()).toBeCloseTo(before, 0);
    expect(Math.abs(heat() - before)).toBeLessThan(0.5);
  });

  it('goes cold in the coals over a night, and is not lost', () => {
    open(undefined, true);
    give(block());
    light();
    intoCoals();
    rig.use('cot');
    rig.seconds(2);
    expect(smelting().lumps[0]!.nowK).toBeLessThan(1000);
    expect(bloom()!.massKg).toBeGreaterThan(4.2);
  });
});

describe('lime, brick and steel', () => {
  it('bricks pressed today burst in tonight\'s fire, and are sound after a night of drying', () => {
    open();
    bareYard();
    const [x, z] = PLACES.dressingStone;
    for (const [stuff, massKg] of [['clay', 20], ['sand', 8], ['oldBrick', 14]] as const) heap(stuff, massKg, x + 1.2, z - (stuff === 'clay' ? 0 : stuff === 'sand' ? 0.9 : -0.9));
    outside();
    rig.standAt('smelt:dressingStone:bricks');
    expect(prompt()).toContain('no mould');
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    give({ kind: 'thing', thing: 'brickMould', where: floor(x + 0.3, z - 1.2) });
    pressBricks(4);
    expect(kg('rawBrick')).toBeCloseTo(12.8, 6);
    rig.use(`item:${heaps('rawBrick')[0]!.id}`);
    rig.standAt('smelt:roastPit');
    expect(prompt(), 'said before it is too late').toMatch(/damp.*would burst.*spread/);
    rig.press('KeyE');
    rig.frame(2);
    expect(prompt()).toMatch(/dark with damp/);
    fire();
    expect(said()).toContain('burst');
    expect(kg('firebrick')).toBeLessThan(5);
    pressBricks(3);
    night();
    outside();
    const had = kg('firebrick');
    rig.use(`item:${heaps('rawBrick')[0]!.id}`);
    rig.standAt('smelt:roastPit');
    expect(prompt()).not.toContain('damp');
    rig.press('KeyE');
    fire();
    expect(kg('firebrick') - had).toBeCloseTo(9.6 * 0.92, 1);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });
  const pressBricks = (count: number) => {
    rig.use('smelt:dressingStone:bricks');
    expect(rig.state().work).toBe('bricks');
    rig.left(true);
    rig.seconds(1.4 * count + 0.2);
    rig.left(false);
    rig.press('KeyE');
  };
  /** Wood is laid on what the pit holds, it burns through the night, and is taken off in the morning. */
  const fire = () => {
    rig.use(`item:${heaps('cordwood').sort((a, b) => b.massKg - a.massKg)[0]!.id}`);
    for (let i = 0; i < 4; i++) rig.use('smelt:roastPit');
    drop(0.4, 5.4);
    rig.use('smelt:roastPit');
    night();
    outside();
    rig.use('smelt:roastPit');
    rig.frame(3);
  };
  const clayAndMould = () => {
    const [x, z] = PLACES.dressingStone;
    for (const [stuff, massKg] of [['clay', 20], ['sand', 8], ['oldBrick', 14]] as const) heap(stuff, massKg, x + 1.2, z - (stuff === 'clay' ? 0 : stuff === 'sand' ? 0.9 : -0.9));
    give({ kind: 'thing', thing: 'brickMould', where: floor(x + 0.3, z - 1.2) });
  };
  it('one new brick leaves a dry pile dry, whether it lies beside it or far off', () => {
    open();
    clayAndMould();
    outside();
    pressBricks(5);
    night();
    outside();
    pressBricks(1);
    // It was pressed where the dry ones lie, and is not among them.
    const piles = () => heaps('rawBrick').map(({ massKg }) => massKg).sort((a, b) => a - b);
    expect(piles()).toEqual([expect.closeTo(3.2, 6), expect.closeTo(16, 6)]);
    rig.use(`item:${heaps('rawBrick').find(({ massKg }) => massKg < 10)!.id}`);
    rig.use('smelt:dressingStone');
    expect(piles(), 'set down beside the stone').toHaveLength(2);
    rig.use(`item:${heaps('rawBrick').find(({ massKg }) => massKg > 10)!.id}`);
    rig.use('smelt:roastPit');
    fire();
    expect(said()).not.toContain('burst');
    expect(kg('firebrick')).toBeCloseTo(16 * ROAST.brick, 1);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });
  it('an armful of a fresh pile is as damp as the pile', () => {
    open();
    outside();
    const [x, z] = PLACES.roastPit;
    const pile = heap('rawBrick', 32, x + 1.5, z + 1.2, { dryAtH: rig.journey.hoursNow() + ROAST.brickDriesH });
    rig.use(`item:${pile}`);
    expect(items().inHands()!.id).not.toBe(pile);
    rig.use('smelt:roastPit');
    expect(smelting().pits.roastPit!.load).toMatchObject({ massKg: 25, dryInH: expect.closeTo(ROAST.brickDriesH, 1) });
    // Taken off again it is still damp, and goes back on the pile.
    rig.use('smelt:roastPit');
    rig.frame(2);
    for (const one of heaps('rawBrick')) expect(one.dryAtH).toBeCloseTo(rig.journey.hoursNow() + ROAST.brickDriesH, 1);
  });

  it('limestone burnt overnight is quicklime, and no raw stone is laid on it before it is off', () => {
    open();
    const [px, pz] = PLACES.roastPit;
    const stone = heap('limestone', 20, px + 1.6, pz + 1.4), wood = heap('cordwood', 25, px - 1.6, pz - 1.6);
    outside();
    rig.use(`item:${stone}`);
    rig.use('smelt:roastPit');
    rig.use(`item:${wood}`);
    for (let i = 0; i < 5; i++) rig.use('smelt:roastPit');
    expect(items().inHands()).toBeNull();
    rig.use('smelt:roastPit');
    night();
    outside();
    rig.use(`item:${heap('limestone', 5, px + 1.6, pz + 1.4)}`);
    rig.standAt('smelt:roastPit');
    expect(prompt()).toContain('has been in the fire. Take it off first');
    rig.press('KeyE');
    rig.frame(2);
    expect(items().inHands()).toMatchObject({ stuff: 'limestone', massKg: 5 });
    drop(px + 1.6, pz + 1.4);
    rig.use('smelt:roastPit');
    rig.frame(3);
    expect(kg('quicklime')).toBeCloseTo(11.2, 1);
    expect(kg('limestone')).toBeCloseTo(5, 6);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });

  it('a bar laid in the box overnight under a tall chimney comes out as steel, with its make-up and history', () => {
    open(undefined, true);
    coalsAndClay();
    const bar = rackBar(), before = carbon(bar);
    rig.use(`item:${bar.id}`);
    for (let i = 0; i < 7; i++) rig.use('smelt:steelBox');
    expect(smelting().boxes.steelBox).toMatchObject({ lit: true, seams: 4, bars: [{ id: bar.id }] });
    expect(items().get(bar.id)!.where.at).toBe('away');
    rig.use('cot');
    rig.use('smelt:steelBox');
    rig.frame(3);
    const { piece } = items().get(bar.id) as PieceItem;
    expect(carbon(bar)).toBeGreaterThan(before + 0.1);
    expect(piece.origin).toMatchObject({ steeled: 1 });
    expect(happened()).toContain('steeled');
  });
  const coalsAndClay = (clayKg = 6) => {
    heap('charcoal', 12, -1.7, -0.6);
    if (clayKg > 0) heap('clay', clayKg, 1.1, -0.5);
  };
  const rackBar = (n = 0) => items().all().filter((item): item is PieceItem => item.kind === 'piece' && item.name === 'Bar')[n]!;
  const carbon = ({ id }: { id: number }) => {
    const { piece } = items().get(id) as PieceItem;
    return piece.composition?.c ?? STEELS[piece.steel].carbonPct;
  };

  it('what comes out of a box on the hearth lies on the floor in the room, where it can be picked up', () => {
    open(undefined, true);
    coalsAndClay(0);
    for (let i = 0; i < 2; i++) {
      give({ ...structuredClone(rackBar()), id: undefined, where: floor(1.6, 0.6 + 0.3 * i) } as unknown as NewItem);
    }
    const bars = [0, 1, 2, 3].map((i) => rackBar(i).id), coal = kg('charcoal');
    for (const id of bars) {
      rig.use(`item:${id}`);
      rig.use('smelt:steelBox');
    }
    expect(smelting().boxes.steelBox!.bars).toHaveLength(4);
    rig.use('smelt:steelBox');
    expect(kg('charcoal')).toBeCloseTo(coal - BOX.coalKg, 6);
    rig.standAt('smelt:steelBox');
    expect(prompt()).toContain('light them');
    rig.press('KeyE');
    rig.seconds(1);
    const from = heaps('charcoal').map(({ id }) => id);
    rig.press('KeyE');
    rig.frame(3);
    expect(kg('charcoal')).toBeCloseTo(coal, 1);
    const out = [...bars.map((id) => items().get(id)!), ...heaps('charcoal').filter(({ id }) => !from.includes(id))];
    for (const { id, where } of out) {
      if (where.at !== 'floor') throw new Error(`${id} is ${where.at}`);
      const { x, y, z } = where.pose;
      expect(y, `item ${id}`).toBe(0);
      expect(x > ROOM.minX + 0.2 && x < ROOM.maxX - 0.2 && z > ROOM.minZ + 0.2 && z < ROOM.maxZ - 0.2, `item ${id} at ${x}, ${z}`).toBe(true);
      expect(Math.hypot(x - rig.player.x, z - rig.player.z), `item ${id}`).toBeLessThan(1.7);
    }
    for (const id of bars) {
      rig.use(`item:${id}`);
      expect(items().inHands()?.id, 'found under the reticle').toBe(id);
      drop(2, 1.5);
    }
  });
  it('a box that only smoked for a moment has done nothing to a bar, and it was no night in it', () => {
    open(undefined, true);
    coalsAndClay();
    const bar = rackBar(), hard = bar.rest.bar.workHardening.map(() => 0.7);
    items().change(bar.id, { rest: { ...bar.rest, bar: { ...bar.rest.bar, workHardening: hard } } });
    rig.use(`item:${bar.id}`);
    for (let i = 0; i < 7; i++) rig.use('smelt:steelBox');
    expect(smelting().boxes.steelBox!.lit).toBe(true);
    rig.seconds(3);
    rig.use('smelt:steelBox');
    rig.frame(2);
    const { piece, rest, where } = items().get(bar.id) as PieceItem;
    expect(where.at).toBe('floor');
    expect(rest.bar.workHardening[3]).toBeCloseTo(0.7, 6);
    expect(piece.origin?.steeled).toBeUndefined();
    expect(happened()).not.toContain('steeled');
    expect(said()).toContain('hardly caught');
  });
  it('under the ruin\'s chimney a night in the box softens the iron and puts nothing in it, and that is said', () => {
    open();
    coalsAndClay();
    const bar = rackBar(), before = carbon(bar);
    rig.use(`item:${bar.id}`);
    for (let i = 0; i < 7; i++) rig.use('smelt:steelBox');
    night();
    rig.use('smelt:steelBox');
    rig.frame(2);
    expect(carbon(bar)).toBeCloseTo(before, 6);
    expect((items().get(bar.id) as PieceItem).piece.origin?.steeled).toBe(1);
    expect(said()).toContain('took nothing up');
  });
  it('a box burnt out without its seal, or with no charcoal by it, gives its bars back', () => {
    open(undefined, true);
    const bar = rackBar();
    rig.use(`item:${bar.id}`);
    rig.use('smelt:steelBox');
    expect(prompt()).toMatch(/wants a full charge.*take the bars out/);
    rig.press('KeyE');
    rig.frame(2);
    expect(items().get(bar.id)!.where.at).toBe('floor');
    expect(happened()).not.toContain('steeled');

    coalsAndClay(0);
    rig.use(`item:${bar.id}`);
    for (let i = 0; i < 3; i++) rig.use('smelt:steelBox');
    // Lit in the morning, and cold by the next.
    expect(smelting().boxes.steelBox).toMatchObject({ lit: true, seams: 0 });
    night();
    expect(smelting().boxes.steelBox).toMatchObject({ lit: false, coalKg: 0 });
    rig.standAt('smelt:steelBox');
    expect(prompt()).toContain('break it open');
    rig.press('KeyE');
    rig.frame(2);
    expect(items().get(bar.id)!.where.at).toBe('floor');
    expect(said()).toContain('eaten where the air came in');
  });
  it('a bar goes from the tongs into the box as the anvil left it, but not while it is hot', () => {
    open(undefined, true);
    const bar = rackBar(), thick = thicknessM(bar);
    rig.use(`item:${bar.id}`);
    rig.use('anvil');
    for (let i = 0; i < 12; i++) {
      rig.swing(0.6);
      rig.seconds(0.3);
    }
    rig.press('KeyE');
    expect(rig.state().location).toBe('held');
    rig.standAt('smelt:steelBox');
    expect(prompt()).toContain('bed the bar');
    rig.press('KeyE');
    rig.frame(2);
    expect(items().get(bar.id)!.where.at).toBe('away');
    expect(smelting().boxes.steelBox!.bars).toMatchObject([{ id: bar.id }]);
    const put = smelting().boxes.steelBox!.bars[0]!;
    expect(put.thicknessM).toBeCloseTo(thicknessM(items().get(bar.id) as PieceItem), 9);
    expect(put.thicknessM).toBeLessThan(thick - 1e-5);

    const hot = rackBar(1), all = (value: number) => hot.rest.bar.surfaceK.map(() => value);
    items().change(hot.id, { rest: { atH: rig.journey.hoursNow(), bar: { ...hot.rest.bar, surfaceK: all(1400), coreK: all(1400) } } });
    rig.use(`item:${hot.id}`);
    expect(rig.state().location).toBe('held');
    rig.use('smelt:steelBox');
    expect(said()).toContain('too hot');
    expect(rig.state().location).toBe('held');
    expect(smelting().boxes.steelBox!.bars).toHaveLength(1);
  });
});

describe('what the yard costs to draw (docs/07 §11)', () => {
  it('with every work in use and nine heaps about, under 160 draws from the adit mouth and from the stream', async () => {
    const pack = <T,>(count: number, one: (i: number) => T) => Array.from({ length: count }, (_, i) => one(i));
    await openWith({
      clamps: { clamp: { ...newClamp(), phase: 'burning', waterKg: 0, woodKg: 0, charKg: 58, litH: 40, doneH: CLAMP.blueH + 3, cracks: pack(4, (i) => ({ angleRad: 1.5 * i, up01: 0.5, open: true, ageH: 3 })) } },
      pits: { roastPit: { ...newPit(), load: { stuff: 'limestone', massKg: 25 }, woodKg: 60, woodLaidKg: 60, lit: true, tempK: 1100 } },
      shafts: { bloomery: { ...newShaft(), lit: true, wet01: 0, cracked01: 0.3, tempK: newShaft().tempK.map(() => 1450), cells: { ...newShaft().cells, coal: newShaft().cells.coal.map(() => 1.4) }, slag: { ...noSlag(), kg: 4, silica: 1 }, ore: { stuff: 'hematite', kg: 5 } } },
      boxes: { steelBox: { ...newBox(), bars: pack(4, (i) => ({ id: 900 + i, thicknessM: 0.02, c: 0.1, p: 0.02, burn01: 0 })), coalKg: 6, seams: 4, lit: true, tempK: 1150, hottestK: 1150, chimneyM: 3 } },
    }, true);
    bareYard();
    for (const [stuff, massKg, x, z] of [['charcoal', 40, -1.7, 8.9], ['hematite', 12, -1.4, 7.9], ['limestone', 20, 3.6, 8.6], ['clay', 10, 5.4, 4.9], ['sand', 20, 6.1, 4.9], ['oldBrick', 14, 5.8, 6.6], ['quicklime', 8, 3.4, 4.6], ['rawBrick', 16, 6.3, 6.6]] as const) heap(stuff, massKg, x, z);
    // The ninth: slag, still glowing before the furnace.
    rig.use('smelt:bloomery');
    rig.press('KeyF');
    rig.press('KeyE');
    expect(kg('slag')).toBeGreaterThan(1);
    const card = createStubRenderer();
    for (const [from, x, z, yaw] of [['the adit mouth', 8.5, 6, Math.PI / 2], ['the stream', 0.5, 13, 0]] as const) {
      Object.assign(rig.player, { x, y: 0, z, yaw, pitch: -0.08 });
      // The eye glides back from the furnace.
      rig.seconds(1);
      // The fire's shadows are drawn once for the yard and then stay.
      card.draw(rig.place().scene, rig.host.cameraRig.camera);
      const { calls, seen } = card.draw(rig.place().scene, rig.host.cameraRig.camera);
      expect(calls, `from ${from}: ${seen.length} seen and ${calls - seen.length} for shadows`).toBeLessThan(160);
    }
  });
});

describe('the smelter\'s save', () => {
  it('brings back a burning clamp, a half-charged furnace and a hot lump as they were', async () => {
    open();
    outside();
    rig.use('smelt:clamp');
    heap('charcoal', 30, PLACES.bloomery[0] - 1.2, PLACES.bloomery[1] - 0.3);
    rig.use('smelt:bloomery');
    for (let i = 0; i < 4; i++) rig.right(true);
    rig.right(false);
    rig.press('KeyF');
    rig.seconds(20);
    rig.press('KeyE');
    give({ kind: 'bloom', massKg: 6, iron: { c: 0.1, s: 0.01, p: 0.02, slag: 24 }, origin: {}, solid01: 0.5, tempK: 1400, atH: rig.journey.hoursNow(), where: floor(3, 6) });
    const saved = await rig.leaveAndSave();
    const was = smelting();
    rig.close();
    open({ saved });
    const now = smelting();
    expect(rig.state().saves).toBe(true);
    expect(now.clamps.clamp!.litH).toBeCloseTo(was.clamps.clamp!.litH, 1);
    expect(now.shafts.bloomery!.cells.coal.reduce((a, b) => a + b)).toBeCloseTo(was.shafts.bloomery!.cells.coal.reduce((a, b) => a + b), 1);
    expect(now.lumps[0]!.nowK).toBeCloseTo(was.lumps[0]!.nowK, -1);
  });
  it('one it cannot read is kept, and the player is told', async () => {
    open();
    const saved = await rig.leaveAndSave();
    rig.close();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    open({ saved: { ...saved, parts: { ...saved.parts, smelting: { version: 1, data: { core: { version: 9 }, toldH: 1 } } } } });
    rig.seconds(1);
    expect(rig.state().saves).toBe(false);
    expect(rig.said.join(' ')).toContain('nothing you do now is saved');
    error.mockRestore();
  });
  it('saves nothing when its worker breaks, and says so', async () => {
    open();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    outside();
    rig.use('smelt:clamp');
    workshop.broken = true;
    rig.seconds(3);
    workshop.broken = false;
    expect(rig.said.join(' ')).toContain('Something broke in the fires');
    await expect(rig.leaveAndSave()).rejects.toThrow('not saved');
    error.mockRestore();
  });
});
