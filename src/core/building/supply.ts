/** What lies within reach of a piece of work, and taking it for that work or giving something back (docs/05 §5). */
import type { Done, Item, MassSource, NewItem, Where } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import type { Take } from '../../game/building/site';
import type { AreaHost } from '../areas/area';

/** How far from the work a thing may lie (m): a barrow set down beside it, or the pile along the wall. */
export const REACH_M = 3.2;
export interface At {
  place: PlaceId;
  x: number;
  z: number;
}

export function createSupply(host: AreaHost, barrow: () => At | null) {
  const { items } = host;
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
    spotOf,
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
    /** Lays things on the ground. Loose stuff joins a heap of its kind that lies right there. */
    layDown(things: readonly NewItem[], at: At & { y?: number; yaw?: number }, from: MassSource) {
      const y = at.y ?? 0, yaw = at.yaw ?? 0;
      things.forEach((thing, i) => {
        // Timber in threes, layer on layer; the rest side by side.
        const long = thing.kind === 'timber';
        const step = long ? { along: 0, across: ((i % 3) - 1) * (thing.widthM + 0.03), up: Math.floor(i / 3) * (thing.thicknessM * 1.2) } : { along: 0.35 * i, across: 0, up: 0 };
        const pose = { x: at.x + Math.cos(yaw) * step.along + Math.sin(yaw) * step.across, y: y + step.up, z: at.z - Math.sin(yaw) * step.along + Math.cos(yaw) * step.across, yaw };
        const added = items.add({ ...thing, where: { at: 'floor', place: at.place, pose } } as NewItem, from);
        if (!added.ok) throw new Error(`It could not be laid down: ${added.why}`);
        if (thing.kind !== 'heap' && thing.kind !== 'part') return;
        const same = items.all().find((one) => one.id !== added.id && one.kind === thing.kind && one.where.at === 'floor' && far(at, spotOf(one)) < 0.9);
        if (same) items.merge(added.id, same.id);
      });
    },
    /**
     * What the hands hold goes into a load: the basket, the barrow or a bin. Loose stuff joins its own kind, and as much of
     * it goes in as there is room for.
     */
    stow(item: Readonly<Item>, to: Where, there: readonly Readonly<Item>[], roomKg: number): Done {
      const mine = there.find((one) => (one.kind === 'heap' && item.kind === 'heap' && one.stuff === item.stuff) || (one.kind === 'part' && item.kind === 'part' && one.part === item.part));
      const part = item.kind === 'heap' && item.massKg > roomKg && roomKg > 0.05 ? { massKg: roomKg } : undefined;
      if (mine) {
        const joined = items.merge(item.id, mine.id, part);
        // Two sets of nails that are not alike lie side by side.
        if (joined.ok || item.kind === 'heap') return joined;
      }
      return part ? items.split(item.id, part, to) : items.move(item.id, to);
    },
    has(at: At, thing: string): boolean {
      return supply.near(at).some((item) => item.kind === 'thing' && item.thing === thing);
    },
  };
  return supply;
}
export type Supply = ReturnType<typeof createSupply>;
