/** The anvil in a Journey, by hand: parting, eyes and bends made as they are made, and what is remembered and kept of it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BilletShape, ToolPattern } from '../src/contracts/billet';
import type { Composition, HeapItem, PieceItem } from '../src/contracts/item';
import { isBent } from '../src/contracts/spine';
import type { Workpiece } from '../src/contracts/workpiece';
import { dimensions, HANDLE_TO, profile } from '../src/forge/patterns';
import { createSimCore } from '../src/sim/simCore';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });

let rig: JourneyRig;
// The first one builds the whole smithy, which takes a busy machine longer than a hook's own 10 s.
beforeEach(() => {
  open();
}, 30_000);
afterEach(() => rig.close());
function open(options?: Parameters<typeof openJourney>[0]) {
  rig = openJourney(options);
}

const items = () => rig.journey.items;
const get = (id: number) => items().get(id) as PieceItem;
const bars = () => items().all().filter((item): item is PieceItem => item.kind === 'piece' && item.name === 'Bar');
const scrap = () => items().all().filter((item): item is HeapItem => item.kind === 'heap' && item.stuff === 'scrap');
/** Iron there is, and iron that ever was. */
const iron = () => items().all().filter((item) => item.kind === 'piece' || (item.kind === 'heap' && item.stuff === 'scrap')).reduce((kg, item) => kg + items().massKg(item), 0);
const balanced = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  expect(items().all().reduce((kg, item) => kg + items().massKg(item), 0)).toBeCloseTo(sum(came) - sum(out), 4);
};

/** The first bar's iron with the guide's own sections past its handle, drawn as long as it then is. */
function shapedTo(guide: ToolPattern): BilletShape {
  const shape = structuredClone(bars()[0]!.piece.shape) as BilletShape;
  for (let i = HANDLE_TO + 1; i < shape.ds.length; i++) {
    const { width, height } = profile(guide, i), was = dimensions(shape, i);
    for (let j = 0; j < 16; j++) {
      const k = (i * 16 + j) * 2;
      shape.section[k] = shape.section[k]! * (width / was.width);
      shape.section[k + 1] = shape.section[k + 1]! * (height / was.height);
    }
    shape.ds[i] = (shape.ds[i]! * was.width * was.height) / (width * height);
  }
  return shape;
}
/** Brings a bar to `tempK` as if out of the fire, of `composition` and changed by `work`, and lays it on the anvil. */
function lay(tempK: number, composition?: Composition, work?: (piece: Workpiece) => void, bar = bars()[0]!): number {
  const { rest } = bar;
  const all = new Float32Array(rest.bar.surfaceK.length).fill(tempK);
  const piece = { ...structuredClone(bar.piece), ...(composition ? { composition } : {}) } as Workpiece;
  work?.(piece);
  expect(items().change(bar.id, {
    piece,
    rest: { ...rest, atH: rig.journey.hoursNow(), bar: { ...rest.bar, surfaceK: all, coreK: all.slice() } },
  }).ok).toBe(true);
  expect(items().move(bar.id, { at: 'hands' }).ok).toBe(true);
  rig.use('anvil');
  if (rig.state().location === 'held') rig.use('anvil');
  expect(rig.state()).toMatchObject({ location: 'anvil', live: bar.id });
  return bar.id;
}
const strike = (times = 1) => {
  for (let k = 0; k < times; k++) {
    rig.swing(0.75);
    rig.seconds(0.3);
  }
};
const advice = () => (rig.hud.setAnvil as { advice?: string } | null)?.advice;
const aim = () => rig.state().aimM as number;
const pickTool = (tool: string) => {
  for (let k = 0; k < 4 && rig.state().tool !== tool; k++) rig.press('KeyT');
  expect(rig.state().tool).toBe(tool);
  rig.frame(3);
};

describe('parting on the hardy', () => {
  it('leaves two bars and all their iron', () => {
    const id = lay(1400);
    const before = iron(), count = bars().length;
    pickTool('hardy');
    rig.hold('KeyD');
    for (let k = 0; k < 60 && 0.3 - aim() < 0.12; k++) rig.frame();
    rig.hold();
    const cutAt = aim();
    expect(advice()).toMatch(/\d+ cm would fall/);
    strike(1);
    expect(rig.state().kerfM).toBeGreaterThan(0.004);
    for (let k = 0; k < 20 && bars().length === count; k++) strike();
    expect(bars()).toHaveLength(count + 1);
    const off = bars().find((bar) => bar.where.at === 'floor')!;
    const lengthOf = (piece: PieceItem) => piece.piece.shape.ds.reduce((a, b) => a + b, 0);
    expect(lengthOf(get(id))).toBeCloseTo(cutAt, 3);
    expect(lengthOf(off)).toBeCloseTo(0.3 - cutAt, 3);
    expect(iron()).toBeCloseTo(before, 4);
    balanced();
    expect(rig.state().happened).toContain('parted');
    // It falls hot, and is picked up as the bar it is.
    expect(Math.max(...off.rest.bar.surfaceK)).toBeGreaterThan(900);
    expect(get(id).record.blows).toBeGreaterThan(2);
  });

  describe('a cut begun', () => {
    /** Lays a bar on the hardy, strikes it twice, and takes it off again. */
    const beginCut = () => {
      const id = lay(1400);
      pickTool('hardy');
      strike(2);
      const { kerfM } = rig.state() as { kerfM: number };
      expect(kerfM).toBeGreaterThan(0.01);
      expect(advice()).toMatch(/% through/);
      rig.press('KeyE');
      rig.frame(3);
      return { id, kerfM };
    };

    it('is still there after a trip to the fire', () => {
      const { kerfM } = beginCut();
      rig.use('anvil');
      pickTool('hardy');
      expect(rig.state().kerfM).toBe(kerfM);
      expect(advice()).toMatch(/% through/);
    });

    it('is not in the next bar laid there', () => {
      const { id: _, where, ...twin } = structuredClone(bars()[0]!) as PieceItem;
      const { id: cut } = beginCut();
      rig.walkTo(0.9, 0.6);
      rig.press('KeyE');
      rig.frame(2);
      expect(rig.journey.live()).toBeNull();
      const made = items().add({ ...twin, where }, 'salvage');
      const other = get((made as { id: number }).id);
      expect(other.id).not.toBe(cut);
      lay(1400, undefined, undefined, other);
      pickTool('hardy');
      expect(rig.state().kerfM).toBe(0);
      expect(advice()).toMatch(/^\d+ cm would fall/);
      expect((rig.hud.setAnvil as { kerf?: unknown }).kerf).toBeUndefined();
    });
  });

  it('a wedge parted where the advice says is a wedge, and what is left in the tongs a bar', () => {
    const id = lay(1400, undefined, (piece) => {
      piece.guide = 'Wedge';
      piece.shape = shapedTo('Wedge');
    });
    const before = iron();
    rig.frame(3);
    expect(advice()).toMatch(/Now part it: aim behind the shape, T for the hardy/);
    const beginsM = get(id).piece.shape.ds.subarray(0, HANDLE_TO + 1).reduce((a, b) => a + b, 0);
    pickTool('hardy');
    rig.hold('KeyD');
    for (let k = 0; k < 200 && aim() > beginsM - 0.002; k++) rig.frame();
    rig.hold();
    items().change(id, { name: 'Wedge' });
    const had = new Set(items().all().map((item) => item.id));
    for (let k = 0; k < 20 && items().all().length === had.size; k++) strike();
    const fell = items().all().find((item) => !had.has(item.id)) as PieceItem;
    expect(fell).toMatchObject({ kind: 'piece', name: 'Wedge', where: { at: 'floor' } });
    expect(fell.piece.shape.ds.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.1);
    expect(get(id).name).toBe('Bar');
    expect(iron()).toBeCloseTo(before, 4);
    balanced();
  });

  it('a short end is scrap of the same iron, and cold iron does not part', () => {
    lay(1400, { c: 0.05, s: 0.02, p: 0.2, slag: 3 });
    pickTool('hardy');
    expect(0.3 - aim()).toBeLessThan(0.1);
    for (let k = 0; k < 20 && scrap().length === 0; k++) strike();
    expect(scrap()).toHaveLength(1);
    expect(scrap()[0]!.iron).toMatchObject({ p: 0.2, slag: 3 });
    balanced();
  });

  it('nothing is cut by a drawn line', () => {
    lay(1400);
    rig.press('KeyC');
    expect(rig.state().cutMode).toBeUndefined();
    expect(rig.said.at(-1)).toMatch(/hardy/);
  });
});

it('an eye: aim, T for the punch, strike till solid, turn, strike through, T for the drift, and no iron is lost', () => {
  const id = lay(1450);
  const before = iron();
  // Aim nearer the middle than the hammer starts.
  pickTool('punch');
  rig.hold('KeyD');
  for (let k = 0; k < 60 && aim() > 0.2; k++) rig.frame();
  rig.hold();
  for (let k = 0; k < 30 && !rig.said.some((s) => s.includes('solid')); k++) strike();
  expect(advice()).toMatch(/Q twice/);
  // Back to the fire and here again: the punch finds the same eye.
  rig.press('KeyE');
  rig.frame(3);
  rig.use('anvil');
  expect(rig.state().tool).toBe('hammer');
  pickTool('punch');
  expect(advice()).toMatch(/Q twice/);
  rig.press('KeyQ');
  rig.press('KeyQ');
  rig.seconds(0.6);
  for (let k = 0; k < 30 && !rig.said.some((s) => s.includes('slug')); k++) strike();
  pickTool('drift');
  for (let k = 0; k < 40 && !rig.said.some((s) => s.includes('drift is home')); k++) strike();
  expect(rig.said.some((s) => s.includes('drift is home')), rig.said.join(' | ')).toBe(true);
  pickTool('hammer');
  rig.press('KeyE');
  rig.frame(3);
  const saved = rig.journey.live()!;
  expect(saved.id).toBe(id);
  expect(iron()).toBeCloseTo(before, 4);
  balanced();
});

it('a bend over the heel: slide it out, strike, and it stays bent when it is put away and taken up again', async () => {
  const id = lay(1450);
  rig.hold('KeyD');
  for (let k = 0; k < 80 && !advice()?.includes('Hanging past'); k++) rig.frame();
  rig.hold();
  expect(advice()).toMatch(/Hanging past the edge/);
  strike(5);
  expect(rig.said.some((s) => s.includes('bends over the edge')), rig.said.join(' | ')).toBe(true);
  rig.press('KeyE');
  rig.frame(3);
  const save = await rig.leaveAndSave();
  rig.close();
  open({ saved: save });
  rig.frame(3);
  expect(rig.state().live).toBe(id);
  const forgeSave = (save.parts.smithy!.data as { game: { piece: PieceItem['piece'] } }).game.piece;
  expect(isBent(forgeSave.shape)).toBe(true);
  balanced();
});

it('B lays the bar across the horn, and a blow past it curves the bar', () => {
  lay(1450);
  rig.press('KeyB');
  rig.frame(3);
  expect(rig.state().across).toBe(true);
  expect(advice()).toMatch(/Hanging past the horn/);
  strike(6);
  expect(rig.said.some((s) => s.includes('bends'))).toBe(true);
  rig.press('KeyB');
  expect(rig.state().across).toBe(false);
});

it('red-short iron tears on the anvil, says so first, and both halves are kept', () => {
  const id = lay(1260, { c: 0.05, s: 0.12, p: 0.02, slag: 1 });
  const before = iron(), count = bars().length + scrap().length;
  rig.press('KeyR');
  rig.press('KeyR');
  for (let k = 0; k < 14 && bars().length + scrap().length === count; k++) strike();
  expect(rig.said.some((s) => s.startsWith('Ragged dark tears')), rig.said.join(' | ')).toBe(true);
  expect(bars().length + scrap().length).toBe(count + 1);
  expect(rig.said.some((s) => s.startsWith('It tears apart'))).toBe(true);
  expect(rig.state().happened).toContain('tore');
  expect(iron()).toBeCloseTo(before, 3);
  expect(get(id).record.blows).toBeGreaterThan(0);
  balanced();
});

it('the record keeps the blows, the heats, the hottest it was and the quench, and nothing is ever finished', () => {
  const id = lay(1300);
  strike(3);
  // A piece of a Journey is worked on for as long as it is used: the finish and the grip are Free forge's.
  const { status } = get(id).piece;
  expect(status.finished).toBe(false);
  rig.press('KeyF');
  rig.press('KeyH');
  rig.frame(2);
  expect(rig.said.join(' ')).not.toMatch(/[Ff]inished|grip/);
  expect(get(id).piece.status).toEqual(status);
  rig.press('KeyE');
  rig.frame(3);
  expect(get(id).record).toMatchObject({ blows: 3 });
  expect(get(id).record.hottestK).toBeGreaterThan(1200);
  rig.use('tub');
  rig.seconds(12);
  expect(get(id).record.quenches).toEqual(['water']);
  expect(rig.state().happened).toContain('quenched');
});

describe('a quench is in the record and the ledger as it was on the screen', () => {
  const steel: Composition = { c: 0.7, s: 0.01, p: 0.01, slag: 0.5 };
  const hardened = (id: number) => {
    rig.press('KeyE');
    rig.frame(3);
    // In a Journey the file says it: the number is overleaf in the ledger.
    expect(rig.said.filter((s) => s.startsWith('Hard')), rig.said.join(' | ')).toEqual(['Hard: a file skates off it. The rest goes in to cool. It is brittle like this, until it is tempered.']);
    expect(get(id).piece.status.finished).toBe(false);
    expect(get(id).record.quenches).toEqual(['water']);
    expect(rig.journey.live()?.id).toBe(id);
  };

  it('of a hot bar taken up by hand and plunged at once', () => {
    const bar = bars()[0]!;
    const all = new Float32Array(bar.rest.bar.surfaceK.length).fill(1150);
    const austenite = new Float32Array(all.length).fill(1);
    const phases = { ...structuredClone(bar.rest.phases ?? createSimCore().snapshot().phases), austenite, peakAustenite: austenite.slice() };
    items().change(bar.id, {
      piece: { ...bar.piece, composition: steel },
      rest: { atH: rig.journey.hoursNow(), phases, bar: { ...bar.rest.bar, surfaceK: all, coreK: all.slice() } },
    });
    items().move(bar.id, { at: 'hands' });
    rig.standAt('tub');
    rig.press('KeyE');
    expect(rig.state().location).toBe('tub');
    rig.seconds(40);
    expect(rig.state().happened).toEqual(['quenched']);
    hardened(bar.id);
  });

  it('of a bar left in the tub while it still hissed', async () => {
    const id = lay(1200, steel);
    rig.press('KeyE');
    rig.frame(2);
    rig.use('tub');
    rig.seconds(1);
    expect(get(id).record.quenches).toEqual([]);
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    rig.seconds(40);
    expect(rig.state().happened).toEqual(['quenched']);
    hardened(id);
  });
});

it('a steel bar put down red is soft when it is picked up, and not hard as if it had been quenched', () => {
  const id = lay(1300, { c: 0.7, s: 0.01, p: 0.01, slag: 0.5 });
  rig.seconds(2);
  rig.press('KeyE');
  rig.frame(3);
  rig.walkTo(0.9, 0.6);
  expect(rig.journey.live()!.location).toBe('held');
  // As the ground does with E: out of the tongs, onto the floor.
  rig.press('KeyE');
  rig.frame(2);
  expect(rig.journey.live()).toBeNull();
  expect(Math.max(...get(id).rest.phases!.austenite)).toBeGreaterThan(0.5);
  rig.journey.items.change(id, { rest: { ...get(id).rest, atH: rig.journey.hoursNow() - 3 } });
  items().move(id, { at: 'hands' });
  rig.use('anvil');
  rig.frame(5);
  if (rig.state().location === 'anvil') rig.press('KeyE');
  rig.frame(5);
  rig.walkTo(0.9, 0.6);
  rig.press('KeyE');
  rig.frame(2);
  const { phases, bar } = get(id).rest;
  expect(Math.max(...bar.surfaceK)).toBeLessThan(300);
  expect(Math.max(...phases!.martensite)).toBeLessThan(0.05);
  expect(Math.max(...phases!.austenite)).toBeLessThan(0.05);
});
