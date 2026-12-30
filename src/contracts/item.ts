/**
 * Items: the one thing that passes between mining, smelting, forging, building and the Journey (docs/07 §4).
 *
 * An item is a real object or a heap of loose stuff, with a mass, a make-up and a history. The item store
 * (`game/items/store.ts`) is the only thing that creates, moves, splits, merges, changes or destroys one, and it keeps
 * a mass ledger that tests check. Everything here survives structured clone, because items go into a save as they are.
 *
 * Frozen for the base game (docs/19). New stuff, woods, parts and things are rows in `stuff.ts`, not changes here.
 */
import type { Holder } from './building';
import type { PlaceId, Stance } from './place';
import type { SimRestore } from './sim';
import type { Handle, PartQuality } from './tool';
import type { Workpiece } from './workpiece';

/** Mass percent; iron is the rest. A later element joins as an optional field, and missing means zero. */
export interface Composition {
  c: number;
  s: number;
  p: number;
  slag: number;
}

/** What the iron went through. Every field is filled by the step that did it, and never removed. */
export interface Origin {
  /** The ore, a key of `STUFF`. Mixed lots keep the heavier one's. */
  ore?: string;
  /** Where it was dug, in words for the ledger: "the first lens". */
  from?: string;
  /** The player's nth smelt. */
  smelt?: number;
  folds?: number;
  /** Nights in the steeling box. */
  steeled?: number;
}

/** What a heap of ore is like. Mixing two heaps averages every number by mass. */
export interface OreMake {
  /** Mass percent of the heap as it is now, so roasting and washing raise `fe`. */
  fe: number;
  silica: number;
  s: number;
  p: number;
  /** Size of the pieces: 0 dust, 0.5 walnut (right for the furnace), 1 as it came from the hill. */
  size01: number;
  /** 1 = every bit of water and carbonate driven off and the ore porous. */
  roasted01: number;
  washed: boolean;
}

export type ItemId = number;

interface ItemBase {
  id: ItemId;
  where: Where;
}

/** Loose stuff measured by mass: ore, charcoal, clay, sand, rubble, slag, scrap iron, cordwood. */
export interface HeapItem extends ItemBase {
  kind: 'heap';
  /** A key of `STUFF`. */
  stuff: string;
  massKg: number;
  /** For an ore. */
  ore?: OreMake;
  /** For scrap iron. */
  iron?: Composition;
  origin?: Origin;
  /** For raw brick: the clock hour at which it is dry all through. None: it is dry. Poured together, the later counts. */
  dryAtH?: number;
}

/** Fresh from the furnace or part worked: not a bar yet. */
export interface BloomItem extends ItemBase {
  kind: 'bloom';
  massKg: number;
  iron: Composition;
  origin: Origin;
  /** 0 a loose sponge, 1 solid metal. */
  solid01: number;
  tempK: number;
  /** Clock hour (`Clock.atH`) at which `tempK` was true. */
  atH: number;
  /** The smelting core's own shape and state of it. Nobody else reads this. */
  detail?: unknown;
}

/**
 * A forged piece: a bar, a drill, a pick head, a blade. While it is in the forge (`where.at` is `live`) the piece store
 * and the sim own its shape and heat, and `piece` and `rest` here are what they were when it went in.
 */
export interface PieceItem extends ItemBase {
  kind: 'piece';
  piece: Workpiece;
  rest: PieceAtRest;
  /** What the player calls it, or the smith's guess from its shape ("Drill"). Shown in prompts and the ledger. */
  name?: string;
  handle?: Handle;
  record: PieceRecord;
}

/** Heat and structure of a piece that is not in the forge. The clock cools it when it is next picked up. */
export interface PieceAtRest extends Pick<SimRestore, 'bar' | 'phases'> {
  /** Clock hour at which it was put down. */
  atH: number;
}

/** What really happened to a piece, for the ledger (docs/06 §4.1). Counted by the stations, never invented. */
export interface PieceRecord {
  blows: number;
  /** Times it went back into the fire. */
  heats: number;
  hottestK: number;
  quenches: ('water' | 'oil')[];
  /** Hottest it was tempered to after its last quench (K). */
  temperedK?: number;
  /** The oxide film its edge showed then, as `SimSnapshot.oxide01`. Left out of games saved before it was kept. */
  temperFilm01?: number;
  dressings: number;
  /** Uses that mattered, by kind: `split`, `drilledM`, `trial`. */
  uses: Record<string, number>;
  /** Stamped with the player's mark. */
  marked?: boolean;
}

export type TimberForm = 'log' | 'post' | 'beam' | 'plank' | 'billet' | 'handle';

export interface TimberItem extends ItemBase {
  kind: 'timber';
  /** A key of `WOODS`. */
  wood: string;
  form: TimberForm;
  lengthM: number;
  widthM: number;
  thicknessM: number;
  /** Water as a share of dry mass: about 0.8 green, 0.15 seasoned. */
  moisture01: number;
}

/** Small forged parts that come in sets: nails, brackets, hinges, wedges. They are all like the first one made. */
export interface PartItem extends ItemBase {
  kind: 'part';
  /** A key of `PARTS`. */
  part: string;
  count: number;
  quality: PartQuality;
}

/** A found or built object that is not worked as metal: the lamp, the sledge, the basket, the compass. */
export interface ThingItem extends ItemBase {
  kind: 'thing';
  /** A key of `THINGS`. */
  thing: string;
}

export type Item = HeapItem | BloomItem | PieceItem | TimberItem | PartItem | ThingItem;

/** An item before it is in the store. */
export type NewItem = Item extends infer I ? (I extends Item ? Omit<I, 'id'> : never) : never;

export type Where =
  | { at: 'hands' }
  | { at: 'belt'; slot: number }
  /** Worn: the basket itself. */
  | { at: 'back' }
  /** In the basket, wherever it is. Things go in only while it is worn. */
  | { at: 'basket' }
  | { at: 'barrow' }
  /** On a rack, a shelf, a hook, or in a bin (`Holder` in building.ts). */
  | { at: 'holder'; holder: string; slot: number }
  /** On the ground, or on a nail in a wall: `roll` is then as in a holder's slot (`Holder`). */
  | { at: 'floor'; place: PlaceId; pose: Omit<Stance, 'pitch'> & { roll?: number } }
  /** In the forge: the piece store says where. At most one item. */
  | { at: 'live' }
  /** Out of the player's reach for now: under a rock fall, or gone to a villager. */
  | { at: 'away'; why: string };

/** Where mass comes from and where it goes. The ledger sums by these, so a test can say "nothing appeared". */
export type MassSource = 'hill' | 'wood' | 'yard' | 'salvage' | 'gift' | 'furnace' | 'forge' | 'build';
/** `air`: water and gas that leave as timber dries and ore roasts. */
export type MassSink = 'hill' | 'furnace' | 'forge' | 'build' | 'fire' | 'air' | 'commission' | 'lost';

/** Why something cannot be done, in words a prompt can show: "It is too heavy to carry." */
export type Refusal = { ok: false; why: string };
export type Done<T = ItemId> = { ok: true; id: T } | Refusal;

export const CARRY = {
  beltSlots: 3,
  basketKg: 25,
  barrowKg: 80,
  /** The heaviest single thing one person lifts: a green post. Loose stuff is carried by the armful, `basketKg`. */
  handsKg: 50,
  /** The heaviest thing that hangs on a belt or counts as small on a shelf. */
  smallKg: 2.5,
} as const;

/** Part of a heap, or some of a set. */
export type Amount = { massKg: number } | { count: number };

/** What areas may do with items. Every call checks the rules and either does all of it or nothing. */
export interface ItemStore {
  get(id: ItemId): Readonly<Item> | undefined;
  all(): readonly Readonly<Item>[];
  massKg(item: Readonly<Item>): number;
  /** What the hands hold, if it is not the live bar. */
  inHands(): Readonly<Item> | null;
  inHolder(holder: string): readonly Readonly<Item>[];
  add(item: NewItem, from: MassSource): Done;
  move(id: ItemId, to: Where): Done;
  /** Takes part of a heap or a set to a new place, as a new item. All of it: the same as `move`. */
  split(id: ItemId, amount: Amount, to: Where): Done;
  /**
   * Pours a heap, or part of it, into another of the same stuff, averaging its make-up by mass; or joins two sets of
   * equal quality. Gives the id that was poured into.
   */
  merge(id: ItemId, into: ItemId, amount?: Amount): Done;
  /**
   * Replaces facts about an item (a roasted heap, a handle, a record). `id`, `kind` and `where` stay. If its mass falls,
   * say where the rest went. It can never rise, but for a handle fitted to a piece, which is booked in from `build`.
   */
  change(id: ItemId, patch: Partial<NewItem>, lost?: MassSink): Done;
  /** Takes it out of the world. */
  remove(id: ItemId, to: MassSink): Done;
  subscribe(listener: (change: ItemChange) => void): () => void;
  /** The racks, shelves and bins there are now. Called by the lead when `Provides` changes. */
  setHolders(holders: readonly Holder[]): void;
  /** Kilograms in and out by source and sink since the Journey began. */
  ledger(): Readonly<{ in: Partial<Record<MassSource, number>>; out: Partial<Record<MassSink, number>> }>;
}

export type ItemChange = { type: 'added' | 'moved' | 'changed' | 'removed'; item: Readonly<Item>; from?: Where };
