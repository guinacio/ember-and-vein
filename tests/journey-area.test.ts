/** The Journey's area in the real game, played without a browser: the first ten minutes, parcels, trials, the end, and the save. */
import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapItem, NewItem, PartItem, PieceItem } from '../src/contracts/item';
import type { JourneySave } from '../src/contracts/journey';
import { DEFAULT_SETTINGS } from '../src/contracts/settings';
import type { AreaHost, CreateArea } from '../src/core/areas/area';
import { eyeOf } from '../src/core/areas/pieceLook';
import { STAND } from '../src/world/journey';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { drawnK, drawnTo, make, pickHead, RIGHT, STEEL } from './helpers/madePieces';
import { EDGES } from './helpers/rockBench';

vi.setConfig({ testTimeout: 60_000 });
/** An empty area in another track's place, to ask the ports as that track does. */
const other = vi.hoisted(() => ({ host: null as AreaHost | null, goesOn: false }));
vi.mock('../src/core/smelting', () => ({
  createSmelting: ((host) => {
    other.host = host;
    return { id: 'smelting', fixtures: () => [], update: ({ active }) => void (other.goesOn = active) };
  }) satisfies CreateArea,
}));
let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
afterEach(() => rig.close());

const items = () => rig.journey.items;
const pick = () => items().all().find((item) => item.kind === 'piece' && item.name === 'Pick') as PieceItem;
const handles = () => items().all().filter((item) => item.kind === 'timber' && item.form === 'handle');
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
/** What the smelter tells of the first smelt (`smelting-journey.test.ts`). */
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
const tryIt = (heldS = 0.7) => {
  rig.use('gate');
  expect(rig.state().work).toBe('trial');
  for (let i = 0; i < 50 && !String(rig.hud.setPrompt).includes('step back'); i++) rig.swing(heldS);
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

  it('the letter on the hearth opens the book, once; Tab opens and shuts it after that, and the clock waits', () => {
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

  it('while the book is open the world stands still as it does on the title card: the bar in the fire, the hill, every area', () => {
    open();
    const bar = items().all().find((item) => item.kind === 'piece' && item.name === 'Bar')!;
    rig.use(`item:${bar.id}`);
    rig.clearHearth();
    while (rig.state().location !== 'hearth') rig.use('hearth');
    rig.standAt('bellows');
    for (let i = 0; i < 6; i++) {
      rig.swing(0.3);
      rig.seconds(1.2);
    }
    rig.host.go('mine', { x: 17, y: 0, z: 5.2, yaw: 0, pitch: 0 });
    rig.frame(3);
    const now = () => ({ hour: rig.journey.hoursNow(), barK: rig.journey.live()!.hottestK });
    const goesOn = () => {
      const { hour, barK } = now();
      rig.seconds(2);
      expect(now().hour).toBeGreaterThan(hour);
      expect(now().barK).not.toBe(barK);
      expect(rig.rock.awake()).toBe(true);
      expect(other.goesOn).toBe(true);
    };
    goesOn();
    rig.press('Tab');
    rig.frame();
    const opened = now();
    rig.seconds(30);
    // Away to the title card and back: the book still lies open.
    rig.frame(5, false);
    rig.seconds(5);
    expect(book()).not.toBeNull();
    expect(now()).toEqual(opened);
    expect(rig.rock.awake()).toBe(false);
    expect(other.goesOn).toBe(false);
    rig.press('Tab');
    expect(book()).toBeNull();
    expect(now()).toEqual(opened);
    goesOn();
    expect(book()).toBeNull();
  });

  it('the letter can be read with a bar in the tongs, and it is still there after', () => {
    open();
    const { id } = items().all().find((item) => item.kind === 'piece' && item.name === 'Bar')!;
    expect(other.host!.forge.take(id).ok).toBe(true);
    rig.frame(2);
    rig.use('letter');
    expect(book()).toMatchObject({ section: 'letters', entry: 'first' });
    rig.press('Tab');
    expect(rig.journey.live()).toMatchObject({ id, location: 'held' });
  });

  it('the pick\'s head slips off for the fire, and goes back on at the block', () => {
    open();
    const { id } = pick();
    rig.use(`item:${id}`);
    const kg = items().massKg(pick());
    rig.takeInTongs();
    expect(items().get(id)!.where.at).toBe('live');
    expect(pick().handle).toBeUndefined();
    expect(handles()).toHaveLength(1);
    expect(rig.said.join(' ')).toContain('slips off');
    balanced();
    rig.use('holder:rack');
    rig.use(`item:${id}`);
    expect(rig.journey.runner.work()).toBeNull();
    rig.use('block');
    expect(rig.state().work).toBe('handle');
    for (let i = 0; i < 5 && rig.state().work; i++) rig.swing(0.7);
    expect(pick().handle).toMatchObject({ wood: 'ash', kind: 'eye', loose01: 0 });
    expect(handles()).toHaveLength(0);
    expect(items().massKg(pick())).toBeCloseTo(kg, 3);
    balanced();
  });

  it('fitting a handle can be left at any time, also while the wood is too tight', () => {
    open();
    const { id } = pick();
    items().change(id, { handle: undefined }, 'lost');
    rig.use(`item:${id}`);
    const wood = items().all().find((item) => item.kind === 'heap' && item.stuff === 'cordwood')!;
    items().split(wood.id, { massKg: 5 }, { at: 'floor', place: 'smithy', pose: { x: -1.7, y: 0, z: 0.8, yaw: 0 } });
    rig.use('block');
    for (let i = 0; i < 2; i++) rig.swing(0.7);
    expect(rig.hud.setPrompt).toMatch(/^It is too tight .*E — leave it$/);
    rig.press('KeyE');
    rig.frame(2);
    expect(rig.state().work).toBeNull();
    expect(pick().handle).toBeUndefined();
    // And begun again: once it fits, E drives the head on.
    rig.use('block');
    for (let i = 0; i < 20 && !String(rig.hud.setPrompt).startsWith('It is right'); i++) rig.swing(i < 2 ? 0.7 : 0.1);
    expect(rig.hud.setPrompt).toMatch(/E — drive the head on$/);
    rig.press('KeyE');
    expect(rig.hud.setPrompt).toContain('drive the head on and wedge it');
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
  const lying = items().get(put.ok ? put.id : 0) as PieceItem;
  const hottest = () => drawnK(other.host!.look(lying));
  rig.seconds(10);
  expect(hottest()).toBeLessThan(1250);
  rig.use('cot');
  rig.frame(2);
  expect(hottest()).toBeLessThan(300);
  expect(items().get(lying.id), 'it is as it was put down, for whoever asks what has become of it').toBe(lying);
});

it('a piece too warm for the hand says that it goes into the tongs, and at the block why nothing is done with it', () => {
  open();
  const { handle: _handle, ...head } = pickHead(0.008, 520);
  head.rest.bar.surfaceK.fill(520);
  const put = items().add({ ...head, where: { at: 'floor', place: 'smithy', pose: { x: 1.4, y: 0, z: 0, yaw: 0 } } }, 'gift');
  const id = put.ok ? put.id : 0;
  rig.standAt(`item:${id}`);
  expect(rig.hud.setPrompt).toMatch(/^Too warm for the hand .* in the tongs$/);
  rig.press('KeyE');
  rig.frame(2);
  expect(items().get(id)!.where.at).toBe('live');
  rig.standAt('block');
  expect(rig.hud.setPrompt).toContain('It would char the wood   ·   Shift + E at the tub cools all of it, or lay it down a while');
  expect(other.host!.forge.putAway({ at: 'floor', place: 'smithy', pose: { x: 1.4, y: 0, z: 0, yaw: 0 } }).ok).toBe(true);
  rig.seconds(240);
  rig.standAt(`item:${id}`);
  expect(rig.hud.setPrompt).toBe('E — pick up the pick');
  rig.press('KeyE');
  rig.frame(2);
  expect(items().inHands()?.id).toBe(id);
});

it('a crank worked to its guide is a crank when it comes from the anvil, and no bar for the next set', () => {
  open();
  const { id: _id, where: _where, ...made } = drawnTo('Crank', 0.55);
  const id = hold({ ...made, name: 'Bar', where: { at: 'hands' } });
  expect(other.host!.forge.take(id).ok).toBe(true);
  rig.frame(2);
  expect(other.host!.forge.putAway({ at: 'hands' }).ok).toBe(true);
  rig.frame(2);
  expect(items().get(id)).toMatchObject({ name: 'Crank' });
  rig.standAt('block');
  expect(rig.hud.setPrompt).toContain('put it with the small parts');
});

describe('a tool in use', () => {
  const none = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };
  const drill = () => make({ name: 'Drill', lengthM: 0.3, outline: [[0, 0.024, 0.024], [0.8, 0.022, 0.022], [1, 0.028, 0.005]], iron: STEEL, hv: 600 });
  const get = (id: number) => items().get(id) as PieceItem;

  it('is, for the pick in the ruin, the edge that the rock tests dig with', () => {
    open();
    const edge = other.host!.tools.edgeOf(items().all().find((item) => item.kind === 'piece' && item.name === 'Pick')!)!;
    expect(edge.radiusM).toBeCloseTo(EDGES.salvagedPick.radiusM, 3);
    expect(edge.hardnessHV / EDGES.salvagedPick.hardnessHV).toBeGreaterThan(0.6);
    expect(edge.hardnessHV / EDGES.salvagedPick.hardnessHV).toBeLessThan(1.4);
  });

  it('wears by what the rock says, tells the player when it matters, and the ledger notes it', () => {
    open();
    const { tools } = other.host!;
    const id = hold(drill());
    expect(tools.miningTool(get(id))).toBe('drill');
    const before = tools.edgeOf(get(id))!;
    expect(before.hardnessHV).toBeGreaterThan(600);
    for (let i = 0; i < 10; i++) tools.wear(id, { ...none, dullM: 1e-4 });
    rig.seconds(11);
    const after = tools.edgeOf(get(id))!;
    expect(after.radiusM - before.radiusM).toBeCloseTo(1e-3, 4);
    expect(rig.said).toContain('The edge is blunt.');
    expect(rig.state().notes).toContain('dulled');
    balanced();
  });

  /** Changes of an item, as the looks and the save hear of them. */
  const writes = (id: number) => {
    const seen: string[] = [];
    items().subscribe(({ type, item }) => { if (item.id === id && type !== 'moved') seen.push(type); });
    return seen;
  };

  it('gathers what nobody can see, and writes the piece and its handle at once', () => {
    open();
    const { tools } = other.host!;
    const { id } = pick();
    rig.use(`item:${id}`);
    rig.frame();
    const before = { edge: tools.edgeOf(pick())!, loose01: pick().handle!.loose01 };
    const seen = writes(id);
    const look = other.host!.look(pick());
    // A blow about every 1.2 s, for half a minute, as in the hill.
    for (let i = 0; i < 25; i++) {
      tools.wear(id, { ...none, dullM: 1.6e-6, bendRad: 1e-4 });
      rig.seconds(1.2);
      if (i === 5) expect(other.host!.look(pick()), 'the same thing to draw').toBe(look);
    }
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.length).toBeLessThanOrEqual(3);
    // What is still in the hand's memory is written when the tool is laid down.
    items().move(id, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 1, yaw: 0 } });
    rig.frame();
    expect(tools.edgeOf(pick())!.radiusM - before.edge.radiusM).toBeCloseTo(25 * 1.6e-6, 7);
    expect(pick().handle!.loose01).toBeGreaterThan(before.loose01 + 25 / 900);
    const { length } = seen;
    rig.seconds(15);
    expect(seen).toHaveLength(length);
    balanced();
  });

  it('is not touched by a blow that did nothing to it', () => {
    open();
    const id = hold(drill());
    const seen = writes(id);
    for (let i = 0; i < 20; i++) {
      other.host!.tools.wear(id, none);
      rig.seconds(1);
    }
    expect(seen).toEqual([]);
  });

  it('that bends a hair with each blow is said to be bent once it is, and once more when it is bad', () => {
    open();
    const id = hold(drill());
    /** After how many blows each was said. */
    const said: Record<string, number[]> = { 'taken a bend': [], 'badly bent': [] };
    for (let blow = 1; blow <= 25; blow++) {
      const { length } = rig.said;
      other.host!.tools.wear(id, { ...none, bendRad: 0.01 });
      rig.seconds(1.2);
      for (const line of rig.said.slice(length)) for (const text in said) if (line.includes(text)) said[text]!.push(blow);
    }
    // Single precision may put a mark one blow later.
    expect([[2], [3]]).toContainEqual(said['taken a bend']);
    expect([[15], [16]]).toContainEqual(said['badly bent']);
    expect(rig.state().happened).toContain('toolFailed');
    rig.seconds(11);
    expect(get(id).piece.shape.bend!.reduce((a, b) => a + b, 0)).toBeCloseTo(0.25, 5);
  });

  it('a chip is written and said at once', () => {
    open();
    const id = hold(drill());
    const kg = items().massKg(get(id));
    other.host!.tools.wear(id, { ...none, chipM: 1e-3 });
    expect(items().massKg(get(id))).toBeLessThan(kg);
    expect(rig.said.at(-1)).toContain('A flake is gone');
    balanced();
  });

  it('a chip off an edge that was hardened and never tempered says what was left out, in the smithy', () => {
    const chip = (record: Partial<PieceItem['record']>, name = 'Drill') => {
      const item = drill();
      const id = hold({ ...item, name, record: { ...item.record, quenches: ['water'], ...record } } as NewItem);
      other.host!.tools.wear(id, { ...none, chipM: 1e-3 });
      rig.seconds(3);
      expect(items().move(id, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 1, yaw: 0 } }).ok).toBe(true);
      return rig.said.filter((line) => line.includes('never tempered')).length;
    };
    open();
    expect(chip({ temperedK: 560 })).toBe(0);
    expect(chip({ quenches: [] })).toBe(0);
    expect(chip({})).toBe(1);
    expect(rig.said).toContain('That drill was hardened and never tempered, so it chips. Heat it again, dip only the tip, and let the colours run to golden straw.');
    // To the colour the anvil asks of each, and all of it where all of it is to be hard.
    chip({}, 'Chisel');
    expect(rig.said).toContain('That chisel was hardened and never tempered, so it chips. Heat it again, dip only the tip, and let the colours run to purple.');
    chip({}, 'Knife');
    expect(rig.said).toContain('That knife was hardened and never tempered, so it chips. Heat it again, plunge it, and temper it to bronze.');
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
    rig.seconds(11);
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
    expect(handles()).toHaveLength(1);
    balanced();
  });

  it('of a set breaks one at a time', () => {
    open();
    const quality = { hardnessHV: 150, toughness01: 0.8, fit01: 0.9, c: 0.1, s: 0.01, p: 0.05, slag: 2 };
    const id = hold({ kind: 'part', part: 'wedge', count: 3, quality, where: { at: 'hands' } });
    const { tools } = other.host!;
    tools.wear(id, { ...none, dullM: 1e-4 });
    expect(items().get(id)).toMatchObject({ count: 3 });
    rig.seconds(11);
    expect(tools.edgeOf(items().get(id)!)!.radiusM).toBeGreaterThan(0.0011);
    tools.wear(id, { ...none, broke: 'body' });
    expect(items().get(id)).toMatchObject({ count: 2 });
    balanced();
  });
});

describe('a set', () => {
  const worked = (made: ReturnType<typeof make>) => {
    made.piece.status.worked = true;
    return made;
  };
  /** As the bars on the old smith's rack. */
  const OLD = { c: 0.12, s: 0.015, p: 0.05, slag: 2.2 };
  const first = (iron = OLD) => worked(RIGHT.alden({ iron }));
  const fire = () => {
    rig.lightHearth();
    rig.seconds(2);
  };
  const bars = () => items().all().filter((item): item is PieceItem => item.kind === 'piece' && item.name === 'Bar');
  const noBars = () => bars().forEach(({ id }) => items().remove(id, 'lost'));
  /** Grams of phosphorus and of slag in everything. */
  const grams = () => items().all().reduce(([p, slag], item) => {
    const iron = item.kind === 'piece' ? item.piece.composition : item.kind === 'part' ? item.quality : item.kind === 'heap' ? item.iron : undefined;
    const kg = iron ? items().massKg(item) - (item.kind === 'piece' && item.handle ? 0.6 : 0) : 0;
    return [p! + kg * 10 * (iron?.p ?? 0), slag! + kg * 10 * (iron?.slag ?? 0)];
  }, [0, 0]);
  const scrap = () => items().all().find((item) => item.kind === 'heap' && item.stuff === 'scrap') as HeapItem | undefined;
  /** What `E` at the block says now, and then does. */
  const atBlock = () => {
    rig.standAt('block');
    const prompt = String(rig.hud.setPrompt);
    const atH = rig.journey.hoursNow();
    rig.use('block');
    return { prompt, hours: rig.journey.hoursNow() - atH };
  };

  it('is made to match its first piece, in hardness, chemistry and shape, and costs a bar and two hours', () => {
    open();
    fire();
    hold(first());
    const before = bars().length;
    const edge = other.host!.tools.edgeOf(items().inHands()!)!;
    const { prompt, hours } = atBlock();
    expect(prompt).toMatch(/make 3 to match it, from a bar and two hours {3}· {3}0\.\d kg of scrap$/);
    const set = items().inHands();
    expect(set).toMatchObject({ kind: 'part', part: 'wedge', count: 3, quality: { p: expect.closeTo(0.05, 9), slag: expect.closeTo(2.2, 9), c: expect.closeTo(0.12, 9) } });
    expect(set!.kind === 'part' && set!.quality.hardnessHV).toBeCloseTo(edge.hardnessHV, 6);
    expect(other.host!.tools.miningTool(set!)).toBe('wedge');
    expect(bars()).toHaveLength(before - 1);
    expect(hours).toBeCloseTo(2, 0);
    balanced();
  });

  it('copies its first as it is now, with the last blows it struck', () => {
    const made = (dullM: number) => {
      open();
      fire();
      const id = hold(first());
      if (dullM) other.host!.tools.wear(id, { dullM, chipM: 0, bendRad: 0, mushroomM: 0 });
      atBlock();
      const { quality } = items().inHands() as PartItem;
      rig.close();
      return quality;
    };
    const keen = made(0), blunt = made(7e-4);
    expect(keen.fit01 - blunt.fit01, 'too little to be said, and it drives worse').toBeGreaterThan(0.05);
  });

  it('of a clean first and a bog bar is a mix of the two, and says so before and after', () => {
    open();
    fire();
    for (const { id, piece } of bars()) items().change(id, { piece: { ...piece, composition: { c: 0.05, s: 0.02, p: 0.25, slag: 7 } } });
    hold(first({ c: 0.1, s: 0.01, p: 0.03, slag: 1 }));
    const { massKg } = items();
    const ownKg = massKg(items().inHands()!);
    const [p, slag] = grams();
    const tough = other.host!.tools.edgeOf(items().inHands()!)!.toughness01;
    const { prompt } = atBlock();
    expect(prompt).toContain('the bar is not the same iron: they will be a mix');
    const set = items().inHands() as PartItem;
    const [nowP, nowSlag] = grams();
    expect(nowP).toBeCloseTo(p!, 3);
    expect(nowSlag).toBeCloseTo(slag!, 2);
    const allKg = massKg(set) + massKg(scrap()!);
    expect(set.quality.p).toBeCloseTo((ownKg * 0.03 + (allKg - ownKg) * 0.25) / allKg, 4);
    expect(scrap()!.iron).toMatchObject({ p: set.quality.p, slag: set.quality.slag, c: set.quality.c, s: set.quality.s });
    expect(set.quality.toughness01, 'a brittle bar makes brittle wedges').toBeLessThan(tough - 0.2);
    expect(rig.said.at(-1)).toContain('mix');
    balanced();
  });

  it('takes the bar nearest in make-up, and none that would not make it bigger', () => {
    open();
    const [near, far] = bars();
    items().change(far!.id, { piece: { ...far!.piece, composition: { ...OLD, slag: 6 } } });
    fire();
    hold(first({ ...OLD, p: 0.06 }));
    atBlock();
    expect(bars().map(({ id }) => id)).toEqual([far!.id]);
    expect(near!.id).not.toBe(far!.id);
    items().remove(items().inHands()!.id, 'lost');
    items().remove(scrap()!.id, 'lost');

    // A strap is one piece, whatever lies on the rack. It wants no fire either.
    const strap = make({ name: 'Strap', lengthM: 0.52, outline: [[0, 0.036, 0.0095], [1, 0.036, 0.0095]], iron: OLD });
    hold(worked(strap));
    const { prompt, hours } = atBlock();
    expect(prompt).toMatch(/put it with the small parts {3}· {3}0\.2 kg of scrap$/);
    expect(hours).toBeLessThan(0.1);
    expect(items().inHands()).toMatchObject({ kind: 'part', part: 'strap', count: 1 });
    expect(bars()).toHaveLength(1);
    balanced();
  });

  it('cut from one heavy piece wants the fire and the hours too', () => {
    open();
    noBars();
    const hinge = hold(worked(RIGHT.miller({ lengthM: 0.52, iron: OLD })));
    expect(items().massKg(items().inHands()!)).toBeGreaterThan(1.2);
    let { prompt, hours } = atBlock();
    expect(prompt).toMatch(/make 2 of it, in two hours/);
    expect(rig.said.at(-1)).toContain('wants a fire');
    expect(items().inHands()?.id).toBe(hinge);
    items().move(hinge, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 6, yaw: 0 } });
    fire();
    items().move(hinge, { at: 'hands' });
    ({ prompt, hours } = atBlock());
    expect(items().inHands()).toMatchObject({ kind: 'part', part: 'hinge', count: 2 });
    expect(hours).toBeCloseTo(2, 0);
    balanced();
  });

  it.each([
    ['Strap hinge', 'hinge', RIGHT.miller()],
    ['Crank', 'crank', make({ name: 'Crank', lengthM: 0.36, outline: [[0, 0.03, 0.017], [1, 0.024, 0.017]], bend: { from: 30, to: 36, rad: 1.5, flat: true }, eye: {} })],
  ])('an eye is not a reason to put a handle in a %s', (name, part, made) => {
    open();
    noBars();
    const id = hold(worked(made));
    expect(items().get(id)).toMatchObject({ name, piece: { eyes: [{ lengthM: 0.022 }] } });
    const { prompt } = atBlock();
    expect(prompt).toContain('put it with the small parts');
    expect(items().inHands()).toMatchObject({ kind: 'part', part, count: 1 });
  });

  it('without a fire or a bar is no set', () => {
    open();
    const id = hold(first());
    rig.use('block');
    expect(rig.said.at(-1)).toContain('wants a fire');
    expect(items().inHands()?.id).toBe(id);
    noBars();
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
    rig.standAt(`item:${broken.id}`);
    expect(rig.hud.setPrompt).toContain('pick up the wedge');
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

  it('for a wedge ends with a blow of Alden\'s own, so bog iron cannot be tapped through it', () => {
    open();
    smelted();
    parcel('alden');
    close();
    hold(RIGHT.alden({ iron: { c: 0.06, s: 0.02, p: 0.2, slag: 3 } }));
    tryIt(0.05);
    expect(rig.said.join(' ')).toMatch(/the block falls in two\. Alden reaches for his own sledge\..*He strikes it once, and it snaps/);
    expect(commission('alden')).toEqual({ stage: 'open', tries: ['snapped'] });
    balanced();
  });

  it('takes the end off a wedge that is hard there, and leaves a shorter wedge and a bit of scrap', async () => {
    await allOpen();
    const id = hold(RIGHT.alden({ iron: STEEL, hv: (t) => (t < 0.1 ? 700 : 220) }));
    const { shape } = (items().get(id) as PieceItem).piece;
    const kg = items().massKg(items().get(id)!), headM = Math.max(...shape.section.slice(0, 32));
    tryIt();
    expect(commission('alden')).toEqual({ stage: 'open', tries: ['headBroke'] });
    expect(rig.said.at(-1)).toContain('has to be soft');
    const left = items().get(id) as PieceItem;
    expect(left.name).toBe('Wedge');
    expect(Math.max(...left.piece.shape.section.slice(0, 32)), 'no wider than it was').toBeLessThanOrEqual(headM + 1e-6);
    const bit = items().all().find((item) => item.kind === 'heap' && item.stuff === 'scrap') as HeapItem;
    expect(bit).toMatchObject({ iron: STEEL, massKg: expect.closeTo(kg - items().massKg(left), 6) });
    expect(bit.massKg).toBeGreaterThan(0.015);
    expect(bit.massKg).toBeLessThan(0.05);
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

  it('a hinge hangs on the pin by its eye, whichever end that is in, and goes out along the gate', async () => {
    await allOpen();
    for (const station of [4, 43]) {
      const id = hold(RIGHT.miller({ eye: { station } }));
      rig.use('gate');
      rig.frame(2);
      const look = other.host!.look(items().get(id)!), middle = look.getWorldPosition(new Vector3());
      look.updateWorldMatrix(true, false);
      const eye = look.localToWorld(new Vector3(eyeOf(look)!, 0, 0));
      // The stand faces the yard: its pin is 35 cm to the east of its middle, and the gate goes west from there.
      expect(eye.x, `station ${station}`).toBeCloseTo(STAND.x + 0.35, 2);
      expect(eye.z).toBeCloseTo(STAND.z - 0.09, 2);
      expect(middle.x).toBeLessThan(eye.x - 0.05);
      rig.press('KeyE');
      rig.frame(2);
      items().remove(id, 'lost');
    }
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
    rig.takeInTongs();
    expect(rig.state().live).toBe(id);
    rig.use('holder:rack');
    rig.frame(2);
    const { name } = items().get(id) as PieceItem;
    expect(name).not.toContain('Alden');
    expect(rig.journey.items.all().length).toBeGreaterThan(5);
  });

  it('can be broken off: it does not count as a try, and the piece keeps what the blows did to it', async () => {
    await allOpen();
    // It leans a little with each blow of the sledge.
    const id = hold(RIGHT.alden({ outline: [[0, 0.024, 0.012], [1, 0.024, 0.003]] }));
    const fresh = items().get(id) as PieceItem;
    const bentRad = () => Math.abs((items().get(id) as PieceItem).piece.shape.bend?.reduce((a, b) => a + b, 0) ?? 0);
    rig.use('gate');
    rig.swing(0.1);
    rig.press('KeyE');
    rig.frame(2);
    expect(rig.state().work).toBeNull();
    expect(commission('alden').tries).toEqual([]);
    expect(items().inHands()?.id).toBe(id);
    expect(items().get(id), 'it is not as it was').not.toEqual(fresh);
    const lean = bentRad();

    // And when the player leaves the world in the middle of one, it is in the save.
    rig.use('gate');
    rig.swing(0.1);
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    const back = items().get(id) as PieceItem;
    expect(back.where.at).toBe('hands');
    expect(back.piece.shape.section).not.toEqual(fresh.piece.shape.section);
    expect(bentRad()).toBeGreaterThanOrEqual(lean);
    balanced();
  });

  it('that ended is in the piece before the player steps back', async () => {
    await allOpen();
    const id = hold(RIGHT.alden({ iron: { c: 0.06, s: 0.02, p: 0.28, slag: 2 } }));
    const kg = items().massKg(items().get(id)!);
    rig.use('gate');
    for (let i = 0; i < 50 && !String(rig.hud.setPrompt).includes('step back'); i++) rig.swing(0.7);
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    expect(items().massKg(items().get(id)!)).toBeLessThan(kg * 0.8);
    balanced();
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
    const knife = make({ name: 'Knife', lengthM: 0.35, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.02, 0.004]], iron: STEEL, hv: 600, bevelRad: 0.6 });
    const bought = hold({ ...knife });
    rig.use('holder:pegs');
    expect(rig.said.at(-1)).toContain('dug by somebody else');
    expect(rig.state().ended).toBe(false);
    items().remove(bought, 'lost');
    hold({ ...knife, piece: { ...knife.piece, origin: { ore: 'hematite', smelt: 3, steeled: 1 } } });
    rig.use('holder:pegs');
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
