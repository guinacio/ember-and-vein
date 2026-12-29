/** The smelter's work by hand, in a Journey without a browser: from ore and wood to a bar on the anvil. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINISHED_HEARTH } from '../src/contracts/building';
import { STEELS } from '../src/contracts/constants';
import type { BloomItem, HeapItem, NewItem, PieceItem } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import { STUFF } from '../src/contracts/stuff';
import { LUMP, lumpOf, type LumpDetail } from '../src/smelt/bloom';
import { SHAFT, stack01 } from '../src/smelt/shaft';
import type { SmeltState } from '../src/smelt/types';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { DRESSED, PLACES } from './helpers/smeltingYard';

vi.setConfig({ testTimeout: 120_000 });
const workshop = vi.hoisted(() => ({ finished: false, broken: false }));
vi.mock('../src/smelt/clamp', async (load) => {
  const real = await load<typeof import('../src/smelt/clamp')>();
  return { ...real, tickClamp: (clamp: never) => {
    if (workshop.broken) throw new Error('broken by the test');
    real.tickClamp(clamp);
  } };
});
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
/** Out of the door, past what stands in the yard. */
const outside = () => {
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6]] as const) expect(rig.walkTo(x, z)).toBe(true);
};

/** Works the furnace as its flame, its slag and its stack ask, until the ore is through, and breaks it open. */
function burn(oreKg = 20) {
  const shaft = () => smelting().shafts.bloomery;
  let beat = 0, charged = 0, turn = 0, pressedS = 0;
  const step = (blow: boolean) => {
    beat += 0.05;
    rig.left(blow && beat % 1.1 < 0.35);
    if (blow && beat % 1.1 < 0.35) pressedS += 0.05;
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
  return { minutes: ((rig.journey.hoursNow() - began) * 6), pressedS };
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
    const stone = () => rig.host.cameraRig.camera && pieces();
    for (let spread = 0; spread < 4 && rig.state().work; spread++) {
      for (let i = 0; i < 12; i++) {
        const lump = stone().find((one) => one.is === 'lump');
        if (!lump) break;
        rig.lookAt(...lump.at);
        rig.swing(0.4);
        rig.frame(8);
      }
      for (let i = 0; i < 20; i++) {
        const waste = stone().find((one) => one.is === 'pale' || one.is === 'brass');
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
    for (const [wx, wz] of [[4.6, 4.4], [0.9, 5.4], [0.9, 9], [1.4, 12], [2.4, 13.2]] as const) expect(rig.walkTo(wx, wz), `to ${wx}, ${wz}`).toBe(true);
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
    rig.walkTo(1.4, 5.6);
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

    // Carried in through the door while it is hot.
    for (const [wx, wz] of [[1.4, 5], [1.4, 3.6], [1.4, 1.9]] as const) expect(rig.walkTo(wx, wz)).toBe(true);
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

describe('welding heat', () => {
  const block = (): NewItem => ({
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
    heap('sand', 5, PLACES.stump[0] + 0.5, PLACES.stump[1] + 0.9);
    light();
    intoCoals();
    expect(pump(1330)).toBeGreaterThan(1300);
    toStump();
    rig.press('KeyF');
    expect(lumpOf(bloom()!).detail.seam).not.toBeNull();
    rig.press('KeyR');
    expect(lumpOf(bloom()!).detail.seam!.sand).toBe(true);
    expect(kg('sand')).toBeCloseTo(4.8, 6);
    rig.press('KeyE');
    items().move(items().inHands()!.id, floor(1.4, 1.6));
    rig.frame(2);
    intoCoals();
    const hotK = pump(1545);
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
    const [x, z] = PLACES.dressingStone;
    for (const [stuff, massKg] of [['clay', 20], ['sand', 8], ['oldBrick', 14]] as const) heap(stuff, massKg, x + 1.2, z - (stuff === 'clay' ? 0 : stuff === 'sand' ? 0.9 : -0.9));
    outside();
    const press = (count: number) => {
      rig.use('smelt:dressingStone:bricks');
      expect(rig.state().work).toBe('bricks');
      rig.left(true);
      rig.seconds(1.4 * count + 0.2);
      rig.left(false);
      rig.press('KeyE');
    };
    press(4);
    expect(kg('rawBrick')).toBeCloseTo(12.8, 6);
    const fire = () => {
      rig.use(`item:${heaps('rawBrick')[0]!.id}`);
      rig.use('smelt:roastPit');
      const wood = heaps('cordwood').sort((a, b) => b.massKg - a.massKg)[0]!;
      rig.use(`item:${wood.id}`);
      for (let i = 0; i < 4; i++) rig.use('smelt:roastPit');
      items().move(items().inHands()!.id, floor(0.4, 5.4));
      rig.use('smelt:roastPit');
      rig.use('cot');
      rig.seconds(1);
      outside();
      rig.use('smelt:roastPit');
      rig.frame(3);
    };
    fire();
    expect(rig.said.join(' ')).toContain('burst');
    expect(kg('firebrick')).toBeLessThan(5);
    press(3);
    rig.use('cot');
    outside();
    const had = kg('firebrick');
    fire();
    expect(kg('firebrick') - had).toBeCloseTo(9.6 * 0.92, 1);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });

  it('limestone burnt overnight is slaked and mixed with three parts of sand into mortar', () => {
    open();
    const [x, z] = PLACES.dressingStone, [px, pz] = PLACES.roastPit;
    const stone = heap('limestone', 20, px + 1.6, pz + 1.4), wood = heap('cordwood', 25, px - 1.6, pz - 1.6);
    heap('sand', 40, x + 1.5, z - 0.7);
    outside();
    rig.use(`item:${stone}`);
    rig.use('smelt:roastPit');
    rig.use(`item:${wood}`);
    for (let i = 0; i < 5; i++) rig.use('smelt:roastPit');
    expect(items().inHands()).toBeNull();
    rig.use('smelt:roastPit');
    rig.use('cot');
    rig.seconds(1);
    outside();
    rig.use('smelt:roastPit');
    rig.frame(3);
    expect(kg('quicklime')).toBeCloseTo(11.2, 1);
    items().move(heaps('quicklime')[0]!.id, floor(x - 1.2, z - 1.1));
    rig.frame(2);
    rig.use('smelt:dressingStone:mortar');
    rig.left(true);
    rig.seconds(1.6 * 3 + 0.2);
    rig.left(false);
    rig.press('KeyE');
    expect(kg('mortar')).toBeCloseTo(12, 6);
    expect(kg('sand')).toBeCloseTo(31, 6);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });

  it('a bar laid in the box overnight under a tall chimney comes out as steel, with its make-up and history', () => {
    open(undefined, true);
    const [x, z] = PLACES.steelBox;
    heap('charcoal', 12, x + 0.9, z + 0.8);
    heap('clay', 6, x - 0.2, z + 1.1);
    const bar = items().all().find((item) => item.kind === 'piece' && item.name === 'Bar')!;
    rig.use(`item:${bar.id}`);
    for (let i = 0; i < 7; i++) rig.use('smelt:steelBox');
    expect(smelting().boxes.steelBox).toMatchObject({ lit: true, seams: 4, bars: [{ id: bar.id }] });
    expect(items().get(bar.id)!.where.at).toBe('away');
    rig.use('cot');
    rig.use('smelt:steelBox');
    rig.frame(3);
    const { piece, where } = items().get(bar.id) as PieceItem;
    expect(where).toMatchObject({ at: 'floor' });
    expect(piece.composition!.c).toBeGreaterThan(STEELS.mild.carbonPct + 0.1);
    expect(piece.origin).toMatchObject({ steeled: 1 });
    expect(happened()).toContain('steeled');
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
    open({ saved: { ...saved, parts: { ...saved.parts, smelting: { version: 1, data: { core: { version: 9 }, toldH: 1, dryH: 0 } } } } });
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
