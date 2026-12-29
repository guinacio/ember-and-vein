/** The Journey's area in the real game, played without a browser: the first ten minutes, parcels, trials, the end, and the save. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewItem, PieceItem } from '../src/contracts/item';
import type { JourneySave } from '../src/contracts/journey';
import { DEFAULT_SETTINGS } from '../src/contracts/settings';
import type { AreaHost, CreateArea } from '../src/core/areas/area';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { make, RIGHT, STEEL } from './helpers/madePieces';

vi.setConfig({ testTimeout: 60_000 });
/** An empty area in another track's place, to ask the ports as that track does. */
const other = vi.hoisted(() => ({ host: null as AreaHost | null }));
vi.mock('../src/core/smelting', () => ({
  createSmelting: ((host) => {
    other.host = host;
    return { id: 'smelting', fixtures: () => [], update() {} };
  }) satisfies CreateArea,
}));
let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
afterEach(() => rig.close());

const items = () => rig.journey.items;
const pick = () => items().all().find((item) => item.kind === 'piece' && item.name === 'Pick') as PieceItem;
const poles = () => items().all().filter((item) => item.kind === 'timber' && item.form === 'pole');
interface Shown { section: string; entry: string | null; text: string }
const book = () => rig.state().ledger as Shown | null;
const commission = (id: string) => (rig.state().commissions as Record<string, { stage: string; tries: string[] }>)[id]!;
const balanced = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  expect(items().all().reduce((kg, item) => kg + items().massKg(item), 0)).toBeCloseTo(sum(came) - sum(out), 5);
};
const hold = (item: NewItem): number => {
  const put = items().add({ ...item, where: { at: 'hands' } } as NewItem, 'gift');
  if (!put.ok) throw new Error(put.why);
  rig.frame();
  return put.id;
};
/** What a track that is not here yet would tell. */
const smelted = () => rig.journey.happen({ type: 'smelted', smelt: 1, ore: 'bogIron', bloomKg: 5, burn: 'good', tapped: true });
/** Rests until the parcel has come, and opens it. */
const parcel = (id: string) => {
  for (let i = 0; i < 6 && commission(id).stage === 'waiting'; i++) rig.use('cot');
  expect(commission(id).stage).toBe('come');
  rig.walkTo(1.4, 1.2);
  rig.use('gate');
  expect(commission(id).stage).toBe('open');
};
/** A Journey in which every owner has written and waits. */
const allOpen = async () => {
  open();
  const saved = await rig.leaveAndSave();
  rig.close();
  for (const one of (saved.parts.journey as { data: { commissions: { stage: string }[] } }).data.commissions) one.stage = 'open';
  open({ saved });
};
const close = () => { if (book()) rig.press('Tab'); rig.frame(2); };
/** Strokes until the trial ends, and steps back. */
const tryIt = () => {
  rig.use('gate');
  expect(rig.state().work).toBe('trial');
  for (let i = 0; i < 50 && !String(rig.hud.setPrompt).includes('step back'); i++) rig.swing(0.7);
  expect(rig.hud.setPrompt).toContain('step back');
  rig.press('KeyE');
  rig.frame(2);
  expect(rig.state().work).toBeNull();
};

describe('the first morning', () => {
  it('has everything of the list in reach or under the hood, and it all adds up', () => {
    open();
    const things = items().all().flatMap((item) => (item.kind === 'thing' ? [item.thing] : []));
    for (const name of ['hammer', 'sledge', 'pryBar', 'lamp', 'basket', 'hardy', 'eyePunch', 'drift', 'nailPlate', 'woodSaw', 'axe', 'woodChisel', 'drawknife', 'waterFlask', 'brickMould', 'temperPlate', 'oilPot', 'compass']) {
      expect(things).toContain(name);
    }
    for (const item of items().all()) if (item.where.at === 'floor' && item.where.pose.z < 2.4) expect(() => rig.standAt(`item:${item.id}`), JSON.stringify(item.where)).not.toThrow();
    balanced();
  });

  it('the letter by the door opens the book, once; Tab opens and shuts it after that, and the clock waits', () => {
    open();
    rig.use('letter');
    expect(book()).toMatchObject({ section: 'letters', entry: 'first' });
    expect(book()!.text).toContain('runs rusty');
    const at = rig.journey.hoursNow();
    rig.seconds(5);
    expect(rig.journey.hoursNow()).toBe(at);
    rig.press('KeyD');
    expect(book()!.section).toBe('seen');
    rig.press('Tab');
    expect(book()).toBeNull();
    rig.frame(5);
    expect(book()).toBeNull();
    expect(() => rig.use('letter')).toThrow('Nowhere to use');
    rig.press('Tab');
    expect(book()!.section).toBe('seen');
    rig.press('Tab');
    rig.seconds(1);
    expect(rig.journey.hoursNow()).toBeGreaterThan(at);
  });

  it('the pick\'s head slips off for the fire, and goes back on at the block', () => {
    open();
    const { id } = pick();
    rig.use(`item:${id}`);
    const kg = items().massKg(pick());
    rig.use('hearth');
    expect(items().get(id)!.where.at).toBe('live');
    expect(pick().handle).toBeUndefined();
    expect(poles()).toHaveLength(1);
    expect(rig.said.join(' ')).toContain('slips off');
    balanced();
    rig.use('holder:rack');
    rig.use(`item:${id}`);
    expect(rig.journey.runner.work()).toBeNull();
    rig.use('block');
    expect(rig.state().work).toBe('handle');
    for (let i = 0; i < 5 && rig.state().work; i++) rig.swing(0.7);
    expect(pick().handle).toMatchObject({ wood: 'ash', kind: 'eye', loose01: 0 });
    expect(poles()).toHaveLength(0);
    expect(items().massKg(pick())).toBeCloseTo(kg, 3);
    balanced();
  });

  it('without its old handle, one can be made of a stick of firewood', () => {
    open();
    const { id } = pick();
    items().change(id, { handle: undefined } as never, 'lost');
    rig.use(`item:${id}`);
    rig.standAt('block');
    expect(rig.hud.setPrompt).toContain('It wants a handle');
    const wood = items().all().find((item) => item.kind === 'heap' && item.stuff === 'cordwood')!;
    items().split(wood.id, { massKg: 5 }, { at: 'floor', place: 'smithy', pose: { x: -1.7, y: 0, z: 0.8, yaw: 0 } });
    rig.use('block');
    for (let i = 0; i < 40 && rig.state().work; i++) {
      if (String(rig.hud.setPrompt).includes('is right')) rig.press('KeyE');
      rig.swing(0.1);
    }
    expect(pick().handle).toMatchObject({ wood: 'larch', kind: 'eye' });
    balanced();
  });
});

it('a hot piece that is laid down stops glowing as the clock passes', () => {
  open();
  const made = make({ lengthM: 0.3, outline: [[0, 0.024, 0.024], [1, 0.024, 0.024]] });
  made.rest.bar.surfaceK.fill(1300);
  const put = items().add({ ...made, where: { at: 'floor', place: 'smithy', pose: { x: 1.4, y: 0, z: 0, yaw: 0 } } }, 'gift');
  const hottest = () => Math.max(...(items().get(put.ok ? put.id : 0) as PieceItem).rest.bar.surfaceK);
  rig.seconds(10);
  expect(hottest()).toBeLessThan(1250);
  rig.use('cot');
  rig.seconds(4);
  expect(hottest()).toBeLessThan(300);
});

describe('a tool in use', () => {
  const none = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };
  const drill = () => make({ name: 'Drill', lengthM: 0.3, outline: [[0, 0.024, 0.024], [0.8, 0.022, 0.022], [1, 0.028, 0.005]], iron: STEEL, hv: 600 });
  const get = (id: number) => items().get(id) as PieceItem;

  it('wears by what the rock says, tells the player when it matters, and the ledger notes it', () => {
    open();
    const { tools } = other.host!;
    const id = hold(drill());
    expect(tools.miningTool(get(id))).toBe('drill');
    const before = tools.edgeOf(get(id))!;
    expect(before.hardnessHV).toBeGreaterThan(600);
    for (let i = 0; i < 10; i++) tools.wear(id, { ...none, dullM: 1e-4 });
    const after = tools.edgeOf(get(id))!;
    expect(after.radiusM - before.radiusM).toBeCloseTo(1e-3, 4);
    expect(rig.said).toContain('The edge is blunt.');
    expect(rig.state().notes).toContain('dulled');
    balanced();
  });

  it('that breaks leaves both its halves', () => {
    open();
    const id = hold(drill());
    const kg = items().massKg(get(id));
    const count = items().all().length;
    other.host!.tools.wear(id, { ...none, broke: 'body' });
    expect(items().massKg(get(id))).toBeLessThan(kg * 0.7);
    expect(items().all()).toHaveLength(count + 1);
    balanced();
  });

  it('with "Tools really break" off only says that it broke, and stays whole', () => {
    open();
    const { tools } = other.host!;
    vi.spyOn(other.host!, 'settings').mockReturnValue({ ...DEFAULT_SETTINGS, journeyDamage: false });
    const set = hold({ kind: 'part', part: 'wedge', count: 3, quality: { hardnessHV: 150, toughness01: 0.8, fit01: 0.9, c: 0.1, s: 0.01, p: 0.05, slag: 2 }, where: { at: 'hands' } });
    tools.wear(set, { ...none, broke: 'body' });
    expect(items().get(set)).toMatchObject({ count: 3 });
    expect(rig.said).toContain('One of the wedges has broken.');
    items().move(set, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 6, yaw: 0 } });

    const id = hold(drill());
    const { shape } = get(id).piece;
    const count = items().all().length;
    for (const broke of ['body', 'edge', 'head'] as const) tools.wear(id, { ...none, broke });
    expect(get(id).piece.shape).toBe(shape);
    expect(items().all()).toHaveLength(count);
    expect(rig.said).toContain('It has snapped.');
    expect(rig.state().happened).toContain('toolFailed');
    // It still dulls and bends.
    tools.wear(id, { ...none, dullM: 1e-3, bendRad: 0.1, broke: 'body' });
    expect(tools.edgeOf(get(id))!.radiusM).toBeGreaterThan(0.003);
    balanced();
  });

  it('on a handle works loose, comes off in the hands, and the head cannot be swung without it', () => {
    open();
    const { tools } = other.host!;
    const { id } = pick();
    rig.use(`item:${id}`);
    expect(tools.miningTool(pick())).toBe('pick');
    for (let i = 0; i < 1000 && pick().handle; i++) tools.wear(id, none);
    expect(rig.said).toContain('The head rattles on its handle.');
    expect(rig.said).toContain('The head comes off the handle.');
    expect(tools.miningTool(pick())).toBeNull();
    expect(poles()).toHaveLength(1);
    balanced();
  });

  it('of a set breaks one at a time', () => {
    open();
    const quality = { hardnessHV: 150, toughness01: 0.8, fit01: 0.9, c: 0.1, s: 0.01, p: 0.05, slag: 2 };
    const id = hold({ kind: 'part', part: 'wedge', count: 3, quality, where: { at: 'hands' } });
    const { tools } = other.host!;
    tools.wear(id, { ...none, dullM: 1e-4 });
    expect(items().get(id)).toMatchObject({ count: 3 });
    expect(tools.edgeOf(items().get(id)!)!.radiusM).toBeGreaterThan(0.0011);
    tools.wear(id, { ...none, broke: 'body' });
    expect(items().get(id)).toMatchObject({ count: 2 });
    balanced();
  });
});

describe('a set', () => {
  const first = (p: number) => {
    const made = RIGHT.alden({ iron: { c: 0.1, s: 0.01, p, slag: 2 } });
    made.piece.status.worked = true;
    return made;
  };

  it('is made to match its first piece, in hardness, chemistry and shape, and costs a bar and two hours', () => {
    open();
    rig.use('hearth');
    rig.seconds(2);
    hold(first(0.2));
    const bars = () => items().all().filter((item) => item.kind === 'piece' && item.name === 'Bar').length;
    const [before, atH] = [bars(), rig.journey.hoursNow()];
    const edge = other.host!.tools.edgeOf(items().inHands()!)!;
    rig.use('block');
    const set = items().inHands();
    expect(set).toMatchObject({ kind: 'part', part: 'wedge', count: 3, quality: { p: 0.2, slag: 2, c: 0.1 } });
    expect(set!.kind === 'part' && set!.quality.hardnessHV).toBeCloseTo(edge.hardnessHV, 6);
    expect(other.host!.tools.miningTool(set!)).toBe('wedge');
    expect(bars()).toBe(before - 1);
    expect(rig.journey.hoursNow() - atH).toBeCloseTo(2, 0);
    balanced();
  });

  it('without a fire or a bar is no set', () => {
    open();
    const id = hold(first(0.05));
    rig.use('block');
    expect(rig.said.at(-1)).toContain('wants a fire');
    expect(items().inHands()?.id).toBe(id);
    for (const item of items().all()) if (item.kind === 'piece' && item.name === 'Bar') items().remove(item.id, 'lost');
    rig.use('block');
    expect(items().inHands()).toMatchObject({ kind: 'part', count: 1 });
    balanced();
  });
});

describe('a commission', () => {
  it('comes by parcel in the morning, is examined in the hand, tried at the gate, and answered', () => {
    open();
    rig.use('cot');
    expect(commission('alden').stage, 'nothing smelted yet').toBe('waiting');
    smelted();
    parcel('alden');
    expect(rig.said.join(' ')).not.toContain('phosph');
    expect(book()).toMatchObject({ section: 'letters', entry: 'alden' });
    close();
    const broken = items().all().find((item) => item.kind === 'piece' && item.name === "Alden's wedge") as PieceItem;
    expect(broken.piece.composition!.p).toBeGreaterThan(0.25);
    rig.use(`item:${broken.id}`);
    expect(rig.said.at(-1)).toContain('flat and bright');
    // The broken one is not tried again.
    expect(() => rig.use('gate')).toThrow('Nowhere to use');
    items().move(broken.id, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 6, yaw: 0 } });

    const bad = hold(RIGHT.alden({ iron: { c: 0.06, s: 0.02, p: 0.28, slag: 2 } }));
    tryIt();
    expect(commission('alden')).toEqual({ stage: 'open', tries: ['snapped'] });
    expect(rig.said.at(-1)).toContain('Alden: “It broke');
    const left = items().get(bad) as PieceItem;
    expect(left.piece.shape.ds.reduce((a, b) => a + b, 0), 'it is in two').toBeLessThan(0.14);
    expect(left.record.uses.trial).toBe(1);
    balanced();
    items().move(bad, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 6.5, yaw: 0 } });

    const good = hold(RIGHT.alden());
    tryIt();
    expect(commission('alden')).toMatchObject({ stage: 'done' });
    expect(items().get(good)).toBeUndefined();
    expect(items().ledger().out.commission).toBeGreaterThan(0.1);
    expect(items().all()).toContainEqual(expect.objectContaining({ kind: 'part', part: 'feather', count: 6 }));
    balanced();
  });

  it('that breaks a piece says so and leaves it whole when "Tools really break" is off', () => {
    open();
    vi.spyOn(other.host!, 'settings').mockReturnValue({ ...DEFAULT_SETTINGS, journeyDamage: false });
    smelted();
    parcel('alden');
    close();
    const id = hold(RIGHT.alden({ iron: { c: 0.06, s: 0.02, p: 0.28, slag: 2 } }));
    const kg = items().massKg(items().get(id)!);
    tryIt();
    expect(commission('alden')).toEqual({ stage: 'open', tries: ['snapped'] });
    expect(items().massKg(items().get(id)!)).toBeCloseTo(kg, 9);
    expect((items().get(id) as PieceItem).rest.bar.crack.every((c) => c === 0)).toBe(true);
  });

  it('leaves a set in a spring and an opened bend in a hinge, each the way it was bent', async () => {
    await allOpen();
    const bends = (id: number) => {
      const { bend } = (items().get(id) as PieceItem).piece.shape;
      const sum = (k: number) => bend!.filter((_, i) => i % 2 === k).reduce((a, b) => a + b, 0);
      return { flat: sum(0), edgewise: sum(1) };
    };
    const spring = hold(RIGHT.corin({ hv: 200 }));
    tryIt();
    expect(commission('corin').tries).toEqual(['tookSet']);
    expect(Math.abs(bends(spring).flat)).toBeGreaterThan(0.05);
    expect(bends(spring).edgewise).toBe(0);
    items().remove(spring, 'lost');

    const hinge = hold(RIGHT.miller({ outline: [[0, 0.034, 0.005], [1, 0.02, 0.005]] }));
    const before = bends(hinge);
    tryIt();
    expect(commission('miller').tries).toEqual(['opened']);
    expect(bends(hinge).flat, 'the hook is half open').toBeCloseTo(before.flat / 2, 1);
    expect(bends(hinge).edgewise).toBe(0);
  });

  it('the broken tool is iron like any other once it has been forged again', () => {
    open();
    smelted();
    parcel('alden');
    close();
    const { id } = items().all().find((item) => item.kind === 'piece' && item.name === "Alden's wedge")!;
    const { piece } = items().get(id) as PieceItem;
    items().change(id, { piece: { ...piece, status: { ...piece.status, worked: true } } });
    rig.use(`item:${id}`);
    expect(() => rig.use('gate')).toThrow('Nowhere to use');
    rig.use('hearth');
    if (rig.state().live !== id) rig.use('hearth');
    expect(rig.state().live).toBe(id);
    rig.use('holder:rack');
    rig.frame(2);
    const { name } = items().get(id) as PieceItem;
    expect(name).not.toContain('Alden');
    expect(rig.journey.items.all().length).toBeGreaterThan(5);
  });

  it('can be broken off, and then nothing has happened', () => {
    open();
    smelted();
    parcel('alden');
    close();
    const id = hold(RIGHT.alden());
    rig.use('gate');
    rig.swing();
    rig.press('KeyE');
    rig.frame(2);
    expect(rig.state().work).toBeNull();
    expect(commission('alden').tries).toEqual([]);
    expect(items().inHands()?.id).toBe(id);
  });

  it('all four can be done one after another, and then the blade hangs over the hearth', async () => {
    open();
    smelted();
    for (const id of ['alden', 'mara', 'miller', 'corin'] as const) {
      parcel(id);
      close();
      hold(RIGHT[id]());
      tryIt();
      expect(commission(id), rig.said.at(-1)).toMatchObject({ stage: 'done' });
    }
    expect(rig.state().ended).toBe(false);
    const knife = make({ name: 'Knife', lengthM: 0.35, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.02, 0.004]], iron: STEEL, hv: 600 });
    const bought = hold({ ...knife });
    rig.use('pegs');
    expect(rig.said.at(-1)).toContain('dug by somebody else');
    expect(rig.state().ended).toBe(false);
    items().remove(bought, 'lost');
    hold({ ...knife, piece: { ...knife.piece, origin: { ore: 'hematite', smelt: 3, steeled: 1 } } });
    rig.use('pegs');
    expect(rig.state().ended).toBe(true);
    expect(book()).toMatchObject({ section: 'letters', entry: 'ending' });
    close();
    balanced();
    // And it goes on.
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    expect(rig.state().ended).toBe(true);
    rig.use('cot');
    expect(rig.said.at(-1)).toMatch(/^Morning/);
  });
});

describe('the save', () => {
  it('keeps the notes, the letters, the commissions and the pieces', async () => {
    open();
    rig.use('letter');
    close();
    smelted();
    rig.journey.happen({ type: 'dug', stuff: 'bogIron', massKg: 5 });
    parcel('alden');
    close();
    const was = rig.state();
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    const { notes, commissions, ended } = rig.state();
    expect({ notes, commissions, ended }).toEqual({ notes: was.notes, commissions: was.commissions, ended: was.ended });
    expect(() => rig.use('letter'), 'read already').toThrow('Nowhere to use');
  });

  it('with a ledger that cannot be read is kept, and play goes on without writing', async () => {
    open();
    const saved = await rig.leaveAndSave();
    const { data } = saved.parts.journey as { data: Record<string, unknown> };
    for (const journey of [{ version: 2, data }, { version: 1, data: { ...data, commissions: [] } }, { version: 1, data: null }, { version: 1, data: { ...data, known: { notes: 3 } } }]) {
      rig.close();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      open({ saved: { ...saved, parts: { ...saved.parts, journey } } as JourneySave });
      expect(rig.state().saves).toBe(false);
      expect(error).toHaveBeenCalled();
      error.mockRestore();
    }
  });
});
