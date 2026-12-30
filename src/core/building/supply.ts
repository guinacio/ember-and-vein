/** What lies within reach of a piece of work, and taking it for that work or giving something back (docs/05 §5). */
import type { Holder } from '../../contracts/building';
import type { Done, HeapItem, Item, MassSource, NewItem, Where } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { STUFF } from '../../contracts/stuff';
import type { BinSize } from '../../game/building/builds';
import type { Take } from '../../game/building/site';
import type { AreaHost } from '../areas/area';
import { whereabouts } from '../../game/items/whereabouts';
import { createFloor, type Pose } from './floor';

/** How far from the work a thing may lie (m): a barrow set down beside it, or the pile along the wall. */
export const REACH_M = 3.2;
export interface At {
  place: PlaceId;
  x: number;
  z: number;
}

interface Spread {
  x: number;
  z: number;
  yaw?: number;
}
/** Room a heap takes up (m3). */
export const volumeOf = ({ stuff, massKg }: Readonly<Pick<HeapItem, 'stuff' | 'massKg'>>): number => massKg / (STUFF[stuff]?.heapDensity ?? 1500);
/** Loose stuff of one kind, and parts of one kind, lie together. */
const alike = (a: Readonly<NewItem>, b: Readonly<NewItem>): boolean =>
  (a.kind === 'heap' && b.kind === 'heap' && a.stuff === b.stuff) || (a.kind === 'part' && b.kind === 'part' && a.part === b.part);

export interface SupplyPorts {
  barrow(): At | null;
  /** Inside of a bin (m), whose heap is seen as a level. Null: not a bin. */
  binOf(holder: string): BinSize | null;
}

export function createSupply(host: AreaHost, { barrow, binOf }: SupplyPorts) {
  const { items } = host;
  const floor = createFloor(host);
  const far = (from: At, to: At | null): number => (to && to.place === from.place ? Math.hypot(to.x - from.x, to.z - from.z) : Infinity);
  /** Where an item can be reached from, or null: under a fall, in the fire. */
  const spotOf = (item: Readonly<Item>): At | null => {
    const { where } = item;
    const player = { place: host.place(), x: host.player.x, z: host.player.z };
    switch (where.at) {
      case 'hands': case 'belt': case 'back': return player;
      case 'basket': {
        const basket = items.all().find((one) => one.kind === 'thing' && one.thing === 'basket');
        return basket ? spotOf(basket) : null;
      }
      case 'barrow': return barrow();
      case 'floor': return { place: where.place, x: where.pose.x, z: where.pose.z };
      case 'holder': {
        const holder = host.holder(where.holder), slot = holder?.slots[where.slot];
        return holder && slot ? { place: holder.place, x: slot.x, z: slot.z } : null;
      }
      case 'live': case 'away': return null;
    }
  };

  const supply = {
    spotOf, floor,
    /** Things within reach of the work, what the hands hold first and then the nearest. */
    near(at: At): Readonly<Item>[] {
      return items.all().map((item) => ({ item, m: item.where.at === 'hands' ? 0 : far(at, spotOf(item)) + 0.001 }))
        .filter(({ m }) => m <= REACH_M).sort((a, b) => a.m - b.m).map(({ item }) => item);
    },
    /** Takes them out of the world and gives them as they were. */
    take(takes: readonly Take[]): NewItem[] {
      return takes.map(({ id, amount }) => {
        const part = amount ? items.split(id, amount, { at: 'away', why: 'being built in' }) : null;
        const item = items.get(part?.ok ? part.id : id)!;
        const { id: _, ...as } = item;
        items.remove(item.id, 'build');
        return as as NewItem;
      });
    },
    /**
     * Where things lie that are put down together there, or as near to it as they fit: timber in one pile of three rows, on
     * top of what lies in it already, the rest side by side.
     */
    spread(things: readonly Readonly<NewItem | Item>[], { x, z, yaw = 0 }: Spread): Pose[] {
      const long = Math.max(0, ...things.map((one) => (one.kind === 'timber' ? one.lengthM : 0)));
      const pile = long > 0 ? floor.nearest(long, { x, z, yaw }) : null;
      const piled = pile ? items.all().flatMap((one) => (one.kind === 'timber' && one.where.at === 'floor' && one.where.place === host.place()
        ? [{ lengthM: one.lengthM, widthM: one.widthM, thicknessM: one.thicknessM, ...one.where.pose }] : [])) : [];
      let beside = 0;
      return things.map((one) => {
        if (one.kind !== 'timber' || !pile) {
          const along = 0.35 * beside++;
          return floor.nearest(0, { x: x + Math.cos(yaw) * along, z: z - Math.sin(yaw) * along, yaw });
        }
        const [s, c] = [Math.sin(pile.yaw), Math.cos(pile.yaw)];
        const rows = [-1, 0, 1].map((n) => {
          const across = n * (one.widthM + 0.03), at = { ...pile, x: pile.x + s * across, z: pile.z + c * across };
          const under = piled.filter((lies) => Math.abs((lies.x - at.x) * s + (lies.z - at.z) * c) < (lies.widthM + one.widthM) / 2
            && Math.abs((lies.x - at.x) * c - (lies.z - at.z) * s) < (lies.lengthM + one.lengthM) / 2);
          return { ...at, y: Math.max(pile.y, ...under.map((lies) => lies.y + 1.2 * lies.thicknessM)) };
        });
        const lowest = rows.reduce((a, b) => (b.y < a.y - 1e-6 ? b : a));
        piled.push({ lengthM: one.lengthM, widthM: one.widthM, thicknessM: one.thicknessM, ...lowest });
        return lowest;
      });
    },
    /** Lays new things on the floor of the place the player is in. Loose stuff and parts join their like that lie right there. */
    layDown(things: readonly NewItem[], at: Spread, from: MassSource) {
      const place = host.place(), poses = supply.spread(things, at);
      things.forEach((thing, i) => {
        const added = items.add({ ...thing, where: { at: 'floor', place, pose: poses[i]! } } as NewItem, from);
        if (!added.ok) throw new Error(`It could not be laid down: ${added.why}`);
        items.all().filter((one) => one.id !== added.id && alike(one, thing) && one.where.at === 'floor' && far({ place, x: at.x, z: at.z }, spotOf(one)) < 0.9)
          .some((one) => items.merge(added.id, one.id).ok);
      });
    },
    /**
     * What the hands hold goes into a load: the basket, the barrow or a bin. Loose stuff joins its own kind, and as much of
     * it goes in as there is room for.
     */
    stow(item: Readonly<Item>, to: Where, there: readonly Readonly<Item>[], roomKg: number): Done {
      const mine = there.find((one) => alike(one, item));
      const part = item.kind === 'heap' && item.massKg > roomKg && roomKg > 0.05 ? { massKg: roomKg } : undefined;
      if (mine) {
        const joined = items.merge(item.id, mine.id, part);
        // Two sets of nails that are not alike lie side by side.
        if (joined.ok || item.kind === 'heap') return joined;
      }
      return part ? items.split(item.id, part, to) : items.move(item.id, to);
    },
    /** Into a holder: on a free place, or to its like in a bin. As much of it goes in as there is room for, by weight and by volume. */
    store(item: Readonly<Item>, holder: Readonly<Holder>): Done {
      const there = items.inHolder(holder.id), bin = binOf(holder.id);
      const used = new Set(there.map((one) => (one.where.at === 'holder' ? one.where.slot : -1)));
      const slot = Math.max(0, holder.slots.findIndex((_, n) => !used.has(n)));
      let roomKg = holder.maxKg - there.reduce((kg, one) => kg + items.massKg(one), 0);
      if (bin && item.kind === 'heap') {
        const free = bin.w * bin.d * bin.h - there.reduce((m3, one) => m3 + (one.kind === 'heap' ? volumeOf(one) : 0), 0);
        roomKg = Math.min(roomKg, free * (item.massKg / volumeOf(item)));
        if (roomKg < 0.05) return { ok: false, why: `The ${holder.name.toLowerCase()} is full.` };
      }
      return supply.stow(item, { at: 'holder', holder: holder.id, slot }, there, roomKg);
    },
    has(at: At, thing: string): boolean {
      return supply.near(at).some((item) => item.kind === 'thing' && item.thing === thing);
    },
    /** "That wants an axe. One hangs in the smithy." */
    wanting(why: string, thing: string): string {
      const one = items.all().find((item) => item.kind === 'thing' && item.thing === thing);
      const there = one && whereabouts(one, host.holder);
      return there ? `${why} One ${there}.` : why;
    },
  };
  return supply;
}
export type Supply = ReturnType<typeof createSupply>;
