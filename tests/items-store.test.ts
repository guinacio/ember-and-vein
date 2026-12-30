/** The item store: what may go where, and that no mass appears or vanishes (docs/07 §4). */
import { describe, expect, it } from 'vitest';
import { STOCK } from '../src/contracts/constants';
import type { Holder } from '../src/contracts/building';
import { CARRY, type HeapItem, type Item, type ItemChange, type NewItem, type PartItem, type PieceItem, type Where } from '../src/contracts/item';
import { STUFF } from '../src/contracts/stuff';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { createItemStore, itemName } from '../src/game/items/store';

const FLOOR: Where = { at: 'floor', place: 'smithy', pose: { x: 0, y: 0, z: 0, yaw: 0 } };
const store = (saved?: Parameters<typeof createItemStore>[1], handsBusy?: () => boolean) =>
  createItemStore({ volumeM3: forge.volumeM3, ...(handsBusy ? { handsBusy } : {}) }, saved);
type Store = ReturnType<typeof store>;

const heap = (stuff: string, massKg: number, where: Where = FLOOR, more: Partial<HeapItem> = {}): NewItem => {
  const ore = STUFF[stuff]?.ore;
  return { kind: 'heap', stuff, massKg, where, ...(ore ? { ore } : {}), ...more };
};
const thing = (name: string, where: Where = FLOOR): NewItem => ({ kind: 'thing', thing: name, where });
const quality = { hardnessHV: 200, toughness01: 0.8, fit01: 1, c: 0.1, s: 0, p: 0, slag: 0 };
const nails = (count: number, where: Where = FLOOR): NewItem => ({ kind: 'part', part: 'nail', count, quality, where });
const bar = (where: Where = FLOOR): NewItem => ({
  kind: 'piece', piece: newPiece(), rest: { atH: 0 } as PieceItem['rest'], where,
  record: { blows: 0, heats: 0, hottestK: 293, quenches: [], dressings: 0, uses: {} },
});
const added = (s: Store, item: NewItem): number => {
  const result = s.add(item, 'salvage');
  if (!result.ok) throw new Error(result.why);
  return result.id;
};
const sum = (o: object) => Object.values(o).reduce((a: number, b: number) => a + b, 0);
/** What exists is what came in less what went out. */
const balanced = (s: Store) => {
  const { in: came, out: went } = s.ledger();
  expect(s.all().reduce((kg, item) => kg + s.massKg(item), 0)).toBeCloseTo(sum(came) - sum(went), 6);
};

describe('a handle', () => {
  it('comes off a piece and goes on another, the same item before and after, its wood in the ledger', () => {
    const s = store();
    const id = added(s, { ...bar(), handle: { wood: 'ash', moisture01: 0.12, kind: 'eye', loose01: 0 } } as NewItem);
    const [whole, handle] = [s.massKg(s.get(id)!), (s.get(id) as PieceItem).handle!];
    expect(s.change(id, { handle: undefined }).ok, 'the wood has to go somewhere').toBe(false);
    expect(s.change(id, { handle: undefined }, 'build').ok).toBe(true);
    expect(s.massKg(s.get(id)!)).toBeLessThan(whole);
    balanced(s);
    expect(s.change(id, { handle })).toEqual({ ok: true, id });
    expect(s.massKg(s.get(id)!)).toBeCloseTo(whole, 9);
    balanced(s);
    // It brings its own weight and no more.
    const longer = { ...newPiece(), shape: forge.createStock({ ...STOCK, lengthM: STOCK.lengthM * 2 }) };
    const other = added(s, bar());
    expect(s.change(other, { handle, piece: longer })).toEqual({ ok: false, why: 'Nothing gains mass by itself.' });
  });
});

describe('what the hands, belt and basket hold', () => {
  it('hands hold one thing, and not a block of rock', () => {
    const s = store();
    added(s, thing('sledge', { at: 'hands' }));
    expect(s.add(thing('hammer', { at: 'hands' }), 'salvage')).toEqual({ ok: false, why: 'Your hands are full.' });
    const heavy = added(store(), heap('limestone', 140));
    expect(heavy).toBe(1);
    const other = store();
    expect(other.move(added(other, heap('limestone', 140)), { at: 'hands' }).ok).toBe(false);
    expect(other.add(heap('charcoal', CARRY.basketKg + 1, { at: 'hands' }), 'yard').ok, 'more than an armful').toBe(false);
  });

  it('the live bar fills the hands too', () => {
    let busy = true;
    const s = store(undefined, () => busy);
    const hammer = added(s, thing('hammer'));
    expect(s.move(hammer, { at: 'hands' }).ok).toBe(false);
    busy = false;
    expect(s.move(hammer, { at: 'hands' }).ok).toBe(true);
    expect(s.inHands()?.id).toBe(hammer);
  });

  it('the belt has three places for small things', () => {
    const s = store();
    const hammer = added(s, thing('hammer', { at: 'belt', slot: 0 }));
    expect(s.add(thing('lamp', { at: 'belt', slot: 0 }), 'salvage').ok, 'taken').toBe(false);
    expect(s.add(thing('sledge', { at: 'belt', slot: 1 }), 'salvage').ok, 'too big').toBe(false);
    expect(s.add(thing('lamp', { at: 'belt', slot: 3 }), 'salvage').ok, 'no fourth place').toBe(false);
    added(s, nails(20, { at: 'belt', slot: 1 }));
    added(s, bar({ at: 'belt', slot: 2 }));
    expect(s.move(hammer, { at: 'belt', slot: 0 }).ok, 'staying put is allowed').toBe(true);
  });

  it('the basket must be worn, holds 25 kg, and no long tool', () => {
    const s = store();
    expect(s.add(heap('hematite', 5, { at: 'basket' }), 'hill').ok).toBe(false);
    added(s, thing('basket', { at: 'back' }));
    expect(s.add(thing('basket', { at: 'back' }), 'salvage').ok, 'one at a time').toBe(false);
    expect(s.add(thing('sledge', { at: 'back' }), 'salvage').ok).toBe(false);
    added(s, heap('hematite', 20, { at: 'basket' }));
    expect(s.add(heap('hematite', 6, { at: 'basket' }), 'hill')).toEqual({ ok: false, why: 'The basket is full.' });
    expect(s.add(thing('pryBar', { at: 'basket' }), 'salvage').ok).toBe(false);
    added(s, thing('hammer', { at: 'basket' }));
    expect(s.add(heap('hematite', 90, { at: 'barrow' }), 'hill').ok).toBe(false);
    balanced(s);
  });
});

describe('racks and bins', () => {
  const place = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  const holders: Holder[] = [
    { id: 'rack', name: 'Rack', place: 'smithy', takes: ['bar', 'tool'], slots: [place, place], maxKg: 30 },
    { id: 'bin', name: 'Bin', place: 'smithy', takes: ['heap'], slots: [place], maxKg: 100 },
  ];

  it('take what they are for, one thing to a place, up to their weight', () => {
    const s = store();
    const first = added(s, bar());
    expect(s.move(first, { at: 'holder', holder: 'rack', slot: 0 }).ok, 'not built yet').toBe(false);
    s.setHolders(holders);
    expect(s.move(first, { at: 'holder', holder: 'rack', slot: 0 }).ok).toBe(true);
    expect(s.move(added(s, bar()), { at: 'holder', holder: 'rack', slot: 0 }).ok).toBe(false);
    expect(s.move(added(s, bar()), { at: 'holder', holder: 'rack', slot: 2 }).ok).toBe(false);
    expect(s.move(added(s, heap('sand', 10)), { at: 'holder', holder: 'rack', slot: 1 }).ok).toBe(false);
    const sand = added(s, heap('sand', 60, { at: 'holder', holder: 'bin', slot: 0 }));
    const more = added(s, heap('sand', 60));
    expect(s.merge(more, sand).ok, 'more than the bin holds').toBe(false);
    expect(s.merge(more, sand, { massKg: 40 }).ok).toBe(true);
    expect(s.inHolder('bin').map((item) => s.massKg(item))).toEqual([100]);
    expect(s.massKg(s.get(more)!)).toBeCloseTo(20, 9);
    balanced(s);
  });

  it('one bar at a time is in the forge', () => {
    const s = store();
    added(s, bar({ at: 'live' }));
    expect(s.add(bar({ at: 'live' }), 'salvage').ok).toBe(false);
    expect(s.add(heap('scrap', 2, { at: 'live' }), 'salvage').ok).toBe(false);
  });
});

describe('dividing and joining', () => {
  it('part of a heap keeps its make-up, and nothing is lost', () => {
    const s = store();
    const all = added(s, heap('magnetite', 50));
    const taken = s.split(all, { massKg: 18 }, { at: 'hands' });
    expect(taken.ok).toBe(true);
    const [rest, mine] = [s.get(all) as HeapItem, s.inHands() as HeapItem];
    expect([rest.massKg, mine.massKg]).toEqual([32, 18]);
    expect(mine.ore).toEqual(rest.ore);
    balanced(s);
  });

  it('taking all of it, or all but a crumb, moves the heap itself', () => {
    const s = store();
    const id = added(s, heap('charcoal', 10));
    expect(s.split(id, { massKg: 9.9999 }, { at: 'hands' })).toEqual({ ok: true, id });
    expect(s.all()).toHaveLength(1);
    expect(s.massKg(s.get(id)!)).toBe(10);
  });

  it('a refused division changes nothing', () => {
    const s = store();
    const id = added(s, heap('limestone', 100));
    const before = s.get(id);
    expect(s.split(id, { massKg: 40 }, { at: 'hands' }).ok).toBe(false);
    expect(s.split(id, { massKg: -1 }, FLOOR).ok).toBe(false);
    expect(s.split(id, { count: 1 }, FLOOR).ok).toBe(false);
    expect(s.get(id)).toBe(before);
    expect(s.all()).toHaveLength(1);
  });

  it('mixed ore is the average by mass, and what is not all washed is not washed', () => {
    const s = store();
    const ore = STUFF.hematite!.ore!;
    const clean = added(s, heap('hematite', 30, FLOOR, { ore: { ...ore, silica: 6, washed: true }, origin: { ore: 'hematite', from: 'the first lens' } }));
    const raw = added(s, heap('hematite', 10, FLOOR, { ore: { ...ore, silica: 14 }, origin: { ore: 'hematite', from: 'the drift' } }));
    expect(s.merge(raw, clean)).toEqual({ ok: true, id: clean });
    const mixed = s.get(clean) as HeapItem;
    expect(mixed.massKg).toBe(40);
    expect(mixed.ore!.silica).toBeCloseTo(8, 9);
    expect(mixed.ore!.washed).toBe(false);
    expect(mixed.origin!.from, "the heavier lot's").toBe('the first lens');
    expect(s.get(raw)).toBeUndefined();
    expect(s.merge(added(s, heap('magnetite', 1)), clean).ok).toBe(false);
    balanced(s);
  });

  it('a heap keeps its drying hour when it is divided, and bricks poured together are dry when the last one is', () => {
    const s = store();
    const old = added(s, heap('rawBrick', 12, FLOOR, { dryAtH: 10 })), fresh = added(s, heap('rawBrick', 6, FLOOR, { dryAtH: 40 }));
    const part = s.split(old, { massKg: 4 }, { at: 'hands' });
    const dryAtH = (id: number) => (s.get(id) as HeapItem).dryAtH;
    expect([dryAtH(part.ok ? part.id : -1), dryAtH(old), dryAtH(fresh)], 'a new brick does not wet the old ones').toEqual([10, 10, 40]);
    expect(s.merge(fresh, old).ok).toBe(true);
    expect(dryAtH(old)).toBe(40);
    expect(s.merge(part.ok ? part.id : -1, old).ok).toBe(true);
    expect(dryAtH(old), 'the other way round as well').toBe(40);
    const dry = added(s, heap('rawBrick', 5));
    expect(s.merge(added(s, heap('rawBrick', 5)), dry).ok).toBe(true);
    expect(s.get(dry)).not.toHaveProperty('dryAtH');
    balanced(s);
  });

  it('sets join only when they are as good as each other', () => {
    const s = store();
    const a = added(s, nails(20));
    const b = added(s, nails(5));
    expect(s.merge(b, a).ok).toBe(true);
    expect((s.get(a) as PartItem).count).toBe(25);
    const softer = added(s, { ...(nails(5) as PartItem), quality: { ...quality, hardnessHV: 120 } });
    expect(s.merge(softer, a).ok).toBe(false);
    expect(s.split(a, { count: 7 }, { at: 'hands' }).ok).toBe(true);
    expect((s.get(a) as PartItem).count).toBe(18);
    balanced(s);
  });
});

describe('changing and removing', () => {
  it('mass can fall only to somewhere, and can never rise', () => {
    const s = store();
    const ore = added(s, heap('magnetite', 40));
    expect(s.change(ore, { massKg: 41 }).ok).toBe(false);
    expect(s.change(ore, { massKg: 36 }).ok, 'nowhere said').toBe(false);
    expect(s.change(ore, { massKg: 36 }, 'air').ok).toBe(true);
    expect(s.ledger().out.air).toBeCloseTo(4, 9);
    expect(s.change(ore, { kind: 'bloom' } as Partial<NewItem>).ok, 'ore is not iron').toBe(false);
    expect(s.change(ore, { where: { at: 'hands' } }).ok, 'moving is `move`').toBe(false);
    s.remove(ore, 'furnace');
    expect(s.all()).toEqual([]);
    balanced(s);
  });

  it('drying timber loses water', () => {
    const s = store();
    const post = added(s, { kind: 'timber', wood: 'larch', form: 'post', lengthM: 2, widthM: 0.15, thicknessM: 0.15, moisture01: 0.8, where: FLOOR });
    expect(s.massKg(s.get(post)!)).toBeCloseTo(47.8, 1);
    expect(s.move(post, { at: 'hands' }).ok, 'one person lifts a green post, only just').toBe(true);
    expect(s.change(post, { moisture01: 0.15 }, 'air').ok).toBe(true);
    expect(s.massKg(s.get(post)!)).toBeCloseTo(30.5, 1);
    balanced(s);
  });

  it('a bar weighs what its volume of iron does', () => {
    const s = store();
    const id = added(s, bar());
    expect(s.massKg(s.get(id)!)).toBeCloseTo(STOCK.lengthM * STOCK.widthM * STOCK.thicknessM * 7850, 1);
  });

  it('nothing the tables do not know gets in', () => {
    const s = store();
    expect(s.add(heap('gold', 5), 'hill').ok).toBe(false);
    expect(s.add(heap('sand', 0), 'hill').ok).toBe(false);
    expect(s.add(heap('sand', NaN), 'hill').ok).toBe(false);
    expect(s.add(thing('constructor'), 'hill').ok).toBe(false);
    expect(s.add(nails(1.5), 'forge').ok).toBe(false);
    expect(s.all()).toEqual([]);
  });

  it('listeners hear each change after it is true', () => {
    const s = store();
    const heard: ItemChange['type'][] = [];
    const stop = s.subscribe((change) => {
      heard.push(change.type);
      if (change.type !== 'removed') expect(s.get(change.item.id)).toBe(change.item);
    });
    const id = added(s, heap('clay', 10));
    s.split(id, { massKg: 4 }, FLOOR);
    s.remove(id, 'build');
    stop();
    added(s, heap('clay', 10));
    expect(heard).toEqual(['added', 'changed', 'added', 'removed']);
  });
});

describe('a saved store', () => {
  it('comes back the same through structured clone', () => {
    const s = store();
    added(s, thing('basket', { at: 'back' }));
    added(s, heap('bogIron', 12, { at: 'basket' }));
    s.remove(added(s, bar()), 'forge');
    const kept = added(s, bar({ at: 'live' }));
    const back = store(structuredClone(s.save()));
    expect(back.all()).toEqual(s.all());
    expect(back.ledger()).toEqual(s.ledger());
    expect(added(back, thing('hammer')), 'ids are never used twice').toBeGreaterThan(kept);
    balanced(back);
  });

  it('refuses what it cannot read rather than guessing', () => {
    const good = store();
    added(good, heap('sand', 3));
    const part = good.save();
    const bad = (data: unknown, version = 1) => () => store({ version, data });
    const data = part.data as { items: Item[] };
    expect(bad(part.data, 2)).toThrow(/version 2/);
    expect(bad(null)).toThrow();
    expect(bad({ ...data, items: [{ ...data.items[0], stuff: 'gold' }] })).toThrow(/gold/);
    expect(bad({ ...data, items: [data.items[0], data.items[0]] })).toThrow(/id/);
    expect(bad({ ...data, items: [{ id: 1, kind: 'piece', where: { at: 'live' } }] })).toThrow();
  });
});

it('names things as a person would', () => {
  const s = store();
  const name = (item: NewItem) => itemName(s.get(added(s, item))!);
  expect(name(heap('hematite', 1))).toBe('Hematite');
  expect(name(nails(3))).toBe('Nails');
  expect(name(nails(1))).toBe('Nail');
  expect(name(bar())).toBe('Bar');
  expect(name({ kind: 'timber', wood: 'oak', form: 'post', lengthM: 1, widthM: 0.1, thicknessM: 0.1, moisture01: 0.2, where: FLOOR })).toBe('Oak post');
});
