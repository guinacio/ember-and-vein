/**
 * The item store (docs/07 §4): the only code that creates, moves, divides, joins, changes or destroys an item.
 *
 * Each call checks the rules first and then does all of it or nothing. Every kilogram that enters or leaves is written
 * in the ledger, so what exists is always what came in less what went out. Items are never changed in place: a change
 * makes a new object, so a reader may keep one and compare.
 */
import type { BilletShape } from '../../contracts/billet';
import type { Holder } from '../../contracts/building';
import {
  CARRY, type Amount, type Composition, type Done, type HeapItem, type Item, type ItemChange, type ItemId,
  type ItemStore, type MassSink, type MassSource, type NewItem, type OreMake, type PartItem, type PieceItem, type Refusal, type Where,
} from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import { PARTS, STUFF, THINGS, WOODS } from '../../contracts/stuff';

/** Steel, as the sim weighs it (kg/m³). */
const IRON_KG_M3 = 7850;
/** Rounding a mass may drift by without anyone having added iron: shapes are single precision. */
const DRIFT = 1e-4;
/** A heap lighter than this is swept up with what is taken from it. */
const CRUMB_KG = 1e-3;
const HANDLE_KG = 0.6;

export interface ItemStoreOptions {
  volumeM3(shape: BilletShape): number;
  /** The hands are at work with something the store cannot see: the live bar, or the barrow. */
  handsBusy?(): boolean;
}

export interface SavingItemStore extends ItemStore {
  save(): SavedPart;
}

interface SavedItems {
  nextId: number;
  items: Item[];
  in: Partial<Record<MassSource, number>>;
  out: Partial<Record<MassSink, number>>;
}

const VERSION = 1;
const refuse = (why: string): Refusal => ({ ok: false, why });
const done = (id: ItemId): Done => ({ ok: true, id });
const row = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

/** The word for an item where it stands, for prompts: "Hematite", "Oak post", "Nails". */
export function itemName(item: Readonly<Item>): string {
  switch (item.kind) {
    case 'heap': return row(STUFF, item.stuff)?.name ?? item.stuff;
    case 'bloom': return 'Bloom';
    case 'piece': return item.name ?? 'Bar';
    case 'timber': return `${row(WOODS, item.wood)?.name ?? item.wood} ${item.form}`;
    case 'part': return `${row(PARTS, item.part)?.name ?? item.part}${item.count === 1 ? '' : 's'}`;
    case 'thing': return row(THINGS, item.thing)?.name ?? item.thing;
  }
}

/** Small enough for the belt, at this mass (kg). */
export const isSmall = (item: Readonly<Item | NewItem>, massKg: number): boolean =>
  item.kind === 'thing'
    ? row(THINGS, item.thing)?.size === 'small'
    : (item.kind === 'part' || (item.kind === 'piece' && !item.handle)) && massKg <= CARRY.smallKg;
/** Short enough for the basket. Whether there is room left in it is another matter. */
export const fitsBasket = (item: Readonly<Item | NewItem>, massKg: number): boolean =>
  item.kind !== 'timber' && (item.kind !== 'thing' || isSmall(item, massKg)) && (item.kind !== 'piece' || !item.handle);

export function createItemStore(options: ItemStoreOptions, saved?: SavedPart): SavingItemStore {
  const items = new Map<ItemId, Item>();
  const listeners = new Set<(change: ItemChange) => void>();
  let holders = new Map<string, Holder>();
  let nextId = 1;
  let into: Partial<Record<MassSource, number>> = {};
  let out: Partial<Record<MassSink, number>> = {};

  const massKg = (item: Readonly<Item> | NewItem): number => {
    switch (item.kind) {
      case 'heap':
      case 'bloom': return item.massKg;
      case 'piece': return options.volumeM3(item.piece.shape) * IRON_KG_M3 + (item.handle ? HANDLE_KG : 0);
      case 'timber':
        return (row(WOODS, item.wood)?.density ?? NaN) * item.lengthM * item.widthM * item.thicknessM * (1 + item.moisture01);
      case 'part': return (row(PARTS, item.part)?.massKg ?? NaN) * item.count;
      case 'thing': return row(THINGS, item.thing)?.massKg ?? NaN;
    }
  };

  /** Something a table does not know, or an amount that makes no sense. */
  const malformed = (item: Item | NewItem): string | null => {
    if (item.kind === 'heap' && !row(STUFF, item.stuff)) return `unknown stuff "${item.stuff}"`;
    if (item.kind === 'part' && !(Number.isInteger(item.count) && item.count > 0)) return 'a set holds whole parts';
    if (item.kind === 'timber' && !(item.moisture01 >= 0)) return 'timber cannot be drier than dry';
    const mass = massKg(item);
    return Number.isFinite(mass) && mass > 0 ? null : 'it has no mass';
  };

  const small = (item: Item | NewItem): boolean => isSmall(item, massKg(item));

  const at = (place: Where['at'], but?: ItemId): Item[] =>
    [...items.values()].filter((item) => item.where.at === place && item.id !== but);
  const total = (list: readonly Item[]): number => list.reduce((sum, item) => sum + massKg(item), 0);
  const inHolder = (id: string, but?: ItemId): Item[] =>
    at('holder', but).filter((item) => item.where.at === 'holder' && item.where.holder === id);

  const holderTakes = (holder: Holder, item: Item | NewItem): boolean => {
    const { takes } = holder;
    if (small(item) && takes.includes('small')) return true;
    switch (item.kind) {
      case 'heap':
      case 'bloom': return takes.includes('heap');
      case 'part': return takes.includes('heap');
      case 'timber': return takes.includes('timber');
      case 'thing': return takes.includes('tool');
      case 'piece': return takes.includes('bar') || takes.includes('blade') || takes.includes('tool');
    }
  };

  /** Why `item` cannot be at `to`, or null. `but` is an item to ignore: the same one, on its way there. */
  const barred = (item: Item | NewItem, to: Where, but?: ItemId): string | null => {
    const mass = massKg(item);
    switch (to.at) {
      case 'hands':
        if (options.handsBusy?.() || at('hands', but).length) return 'Your hands are full.';
        return mass > (item.kind === 'heap' ? CARRY.basketKg : CARRY.handsKg) + DRIFT ? 'It is too heavy to lift.' : null;
      case 'belt':
        if (!Number.isInteger(to.slot) || to.slot < 0 || to.slot >= CARRY.beltSlots) return 'There is no such place on the belt.';
        if (!small(item)) return 'It is too big for the belt.';
        return at('belt', but).some((other) => other.where.at === 'belt' && other.where.slot === to.slot) ? 'That place on the belt is taken.' : null;
      case 'back':
        if (item.kind !== 'thing' || row(THINGS, item.thing)?.size !== 'worn') return 'It cannot be worn.';
        return at('back', but).length ? 'You already carry a basket.' : null;
      case 'basket':
        if (!at('back').length) return 'You have no basket on.';
        if (!fitsBasket(item, mass)) return 'It does not fit in the basket.';
        return total(at('basket', but)) + mass > CARRY.basketKg + DRIFT ? 'The basket is full.' : null;
      case 'barrow':
        return total(at('barrow', but)) + mass > CARRY.barrowKg + DRIFT ? 'The barrow is full.' : null;
      case 'holder': {
        const holder = holders.get(to.holder);
        if (!holder || !Number.isInteger(to.slot) || to.slot < 0 || to.slot >= holder.slots.length) return 'There is no place for it.';
        if (!holderTakes(holder, item)) return `It does not belong in the ${holder.name.toLowerCase()}.`;
        const there = inHolder(holder.id, but);
        if (there.some((other) => other.where.at === 'holder' && other.where.slot === to.slot)) return 'That place is taken.';
        return total(there) + mass > holder.maxKg + DRIFT ? `The ${holder.name.toLowerCase()} is full.` : null;
      }
      case 'live':
        if (item.kind !== 'piece') return 'Only a bar can go to the forge.';
        return at('live', but).length ? 'There is already a bar in the forge.' : null;
      case 'floor':
      case 'away': return null;
    }
  };

  const put = (item: Item): Item => {
    items.set(item.id, item);
    return item;
  };
  const tell = (change: ItemChange) => {
    for (const listener of listeners) listener(change);
  };
  const enter = (from: MassSource, kg: number) => { into[from] = (into[from] ?? 0) + kg; };
  const leave = (to: MassSink, kg: number) => { out[to] = (out[to] ?? 0) + kg; };

  /** The part of a heap or a set that `amount` asks for, and what stays; or why not. */
  const divide = (item: Item, amount: Amount): { taken: HeapItem | PartItem; rest: HeapItem | PartItem | null } | string => {
    if (item.kind === 'heap' && 'massKg' in amount) {
      if (!(amount.massKg > 0)) return 'There is nothing to take.';
      const taken = Math.min(amount.massKg, item.massKg);
      const rest = item.massKg - taken;
      if (rest < CRUMB_KG) return { taken: item, rest: null };
      return { taken: { ...item, massKg: taken }, rest: { ...item, massKg: rest } };
    }
    if (item.kind === 'part' && 'count' in amount) {
      if (!(Number.isInteger(amount.count) && amount.count > 0)) return 'There is nothing to take.';
      if (amount.count >= item.count) return { taken: item, rest: null };
      return { taken: { ...item, count: amount.count }, rest: { ...item, count: item.count - amount.count } };
    }
    return 'It cannot be divided.';
  };

  const move = (id: ItemId, to: Where): Done => {
    const item = items.get(id);
    if (!item) return refuse('It is not there.');
    const why = barred(item, to, id);
    if (why) return refuse(why);
    const next = put({ ...item, where: { ...to } });
    tell({ type: 'moved', item: next, from: item.where });
    return done(id);
  };

  const store: SavingItemStore = {
    get: (id) => items.get(id),
    all: () => [...items.values()],
    massKg,
    inHands: () => at('hands')[0] ?? null,
    inHolder: (id) => inHolder(id),
    setHolders(next) {
      holders = new Map(next.map((holder) => [holder.id, holder]));
    },
    add(fresh, from) {
      const why = malformed(fresh) ?? barred(fresh, fresh.where);
      if (why) return refuse(why);
      const item = put({ ...fresh, id: nextId++ } as Item);
      enter(from, massKg(item));
      tell({ type: 'added', item });
      return done(item.id);
    },
    move,
    split(id, amount, to) {
      const item = items.get(id);
      if (!item) return refuse('It is not there.');
      const parts = divide(item, amount);
      if (typeof parts === 'string') return refuse(parts);
      if (!parts.rest) return move(id, to);
      const why = barred(parts.taken, to);
      if (why) return refuse(why);
      const rest = put(parts.rest);
      const taken = put({ ...parts.taken, id: nextId++, where: { ...to } });
      tell({ type: 'changed', item: rest });
      tell({ type: 'added', item: taken, from: item.where });
      return done(taken.id);
    },
    merge(id, intoId, amount) {
      const item = items.get(id);
      const target = items.get(intoId);
      if (!item || !target || id === intoId) return refuse('It is not there.');
      const parts = amount ? divide(item, amount) : { taken: item, rest: null };
      if (typeof parts === 'string') return refuse(parts);
      const joined = join(target, parts.taken);
      if (typeof joined === 'string') return refuse(joined);
      // Joining two heaps of one load leaves the load as heavy as it was.
      const why = sameLoad(item.where, target.where) ? null : barred(joined, target.where, intoId);
      if (why) return refuse(why);
      if (parts.rest) put(parts.rest);
      else items.delete(id);
      put(joined);
      tell(parts.rest ? { type: 'changed', item: parts.rest } : { type: 'removed', item });
      tell({ type: 'changed', item: joined });
      return done(intoId);
    },
    change(id, patch, lost) {
      const item = items.get(id);
      if (!item) return refuse('It is not there.');
      if ((patch.kind !== undefined && patch.kind !== item.kind) || patch.where !== undefined) {
        return refuse('A change keeps what a thing is and where it is.');
      }
      const next = { ...item, ...patch, id, where: item.where } as Item;
      const why = malformed(next);
      if (why) return refuse(why);
      // A handle fitted to a piece is the one thing that adds mass: whoever fits it has taken the wood out of the world.
      const fitted = next.kind === 'piece' && next.handle && !(item as PieceItem).handle ? HANDLE_KG : 0;
      const fell = massKg(item) + fitted - massKg(next);
      const drift = DRIFT * Math.max(1, massKg(item));
      if (fell < -drift) return refuse('Nothing gains mass by itself.');
      if (fell > drift && !lost) return refuse('Say where the missing mass went.');
      put(next);
      if (fitted) enter('build', fitted);
      // Rounding is booked too, so the ledger still adds up after ten thousand blows.
      if (fell !== 0) leave(lost ?? 'lost', fell);
      tell({ type: 'changed', item: next });
      return done(id);
    },
    remove(id, to) {
      const item = items.get(id);
      if (!item) return refuse('It is not there.');
      items.delete(id);
      leave(to, massKg(item));
      tell({ type: 'removed', item });
      return done(id);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ledger: () => ({ in: { ...into }, out: { ...out } }),
    save: () => ({ version: VERSION, data: { nextId, items: [...items.values()], in: { ...into }, out: { ...out } } satisfies SavedItems }),
  };

  if (saved) {
    const data = readable(saved);
    for (const item of data.items) {
      const why = malformed(item);
      if (why || items.has(item.id) || !(item.id < data.nextId)) throw new Error(`Saved item ${item.id}: ${why ?? 'its id is not its own'}`);
      items.set(item.id, item);
    }
    ({ nextId, in: into, out } = { nextId: data.nextId, in: { ...data.in }, out: { ...data.out } });
  }
  return store;
}

const KINDS: Record<Item['kind'], true> = { heap: true, bloom: true, piece: true, timber: true, part: true, thing: true };
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Throws when the part is not one of ours: the save is then kept as it is, and not written over. */
function readable(saved: SavedPart): SavedItems {
  const { version, data } = saved;
  if (version !== VERSION) throw new Error(`Items saved as version ${version}; this game reads ${VERSION}`);
  if (!isObj(data) || !Number.isInteger(data.nextId) || !Array.isArray(data.items) || !isObj(data.in) || !isObj(data.out)) {
    throw new Error('Saved items have the wrong form');
  }
  for (const item of data.items as unknown[]) {
    if (!isObj(item) || !Number.isInteger(item.id) || !Object.hasOwn(KINDS, String(item.kind)) || !isObj(item.where) || typeof item.where.at !== 'string') {
      throw new Error('A saved item has the wrong form');
    }
    if (item.kind === 'piece' && !(isObj(item.piece) && isObj(item.piece.shape) && isObj(item.rest) && isObj(item.record))) {
      throw new Error('A saved piece has the wrong form');
    }
  }
  return data as unknown as SavedItems;
}

const sameLoad = (a: Where, b: Where): boolean =>
  a.at === b.at && (a.at !== 'holder' || (b.at === 'holder' && a.holder === b.holder));

const blend = <T extends object>(a: T, b: T, share: number): T => {
  const mixed = { ...a };
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof T>) {
    const [x, y] = [a[key] ?? 0, b[key] ?? 0];
    if (typeof x === 'number' && typeof y === 'number') (mixed as Record<keyof T, unknown>)[key] = x + (y - x) * share;
  }
  return mixed;
};

/** `target` with `taken` added to it, or why they do not mix. */
function join(target: Item, taken: HeapItem | PartItem | Item): Item | string {
  if (target.kind === 'heap' && taken.kind === 'heap') {
    if (target.stuff !== taken.stuff || !target.ore !== !taken.ore || !target.iron !== !taken.iron) return 'They are different stuff.';
    const massKg = target.massKg + taken.massKg;
    const share = taken.massKg / massKg;
    const origin = share > 0.5 ? taken.origin : target.origin;
    const mixed: HeapItem = { ...target, massKg };
    if (target.ore && taken.ore) mixed.ore = { ...blend<OreMake>(target.ore, taken.ore, share), washed: target.ore.washed && taken.ore.washed };
    if (target.iron && taken.iron) mixed.iron = blend<Composition>(target.iron, taken.iron, share);
    if (origin) mixed.origin = origin;
    else delete mixed.origin;
    // One damp brick in a stack is enough.
    const dryAtH = Math.max(target.dryAtH ?? 0, taken.dryAtH ?? 0);
    if (dryAtH > 0) mixed.dryAtH = dryAtH;
    return mixed;
  }
  if (target.kind === 'part' && taken.kind === 'part') {
    const [a, b] = [target.quality, taken.quality];
    const same = target.part === taken.part && (Object.keys(a) as (keyof typeof a)[]).every((key) => a[key] === b[key]);
    return same ? { ...target, count: target.count + taken.count } : 'They are not from the same set.';
  }
  return 'They do not go together.';
}
