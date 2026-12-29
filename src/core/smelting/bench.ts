/**
 * What the works have in common: where things are round a unit, and the heaps that lie beside it. Nobody loads a store:
 * what is on the ground within reach is what there is to work with, and it is seen to shrink.
 */
import type { SmeltUnit } from '../../contracts/building';
import type { Composition, HeapItem, Item, OreMake } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import type { AreaHost } from '../areas/area';

/** How far from a unit a heap may lie and still be at hand (m). */
const AT_HAND_M = 2.4;
/** A heap is poured onto one of the same stuff this near (m). */
const POUR_M = 0.9;

export interface Spot {
  x: number;
  y: number;
  z: number;
}
/** A unit faces the way a person with its yaw looks: whoever works it stands in front of that side. */
export function at({ pose }: Pick<SmeltUnit, 'pose'>, right: number, up: number, front: number): Spot {
  const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw);
  return { x: pose.x + right * c - front * s, y: pose.y + up, z: pose.z - right * s - front * c };
}

export interface Taken {
  massKg: number;
  ore?: OreMake;
  stuff: string;
}

export function createBench(host: AreaHost) {
  const { items } = host;
  const spotOf = (item: Readonly<Item>): (Spot & { place: PlaceId }) | null => {
    const { where } = item;
    if (where.at === 'floor') return { ...where.pose, place: where.place };
    if (where.at !== 'holder') return null;
    const holder = host.holder(where.holder), slot = holder?.slots[where.slot];
    return holder && slot ? { ...slot, place: holder.place } : null;
  };
  /** Heaps at hand, those in the hands first, then the nearest. */
  const heaps = (unit: SmeltUnit, wanted: (heap: Readonly<HeapItem>) => boolean): Readonly<HeapItem>[] => {
    const found: { heap: Readonly<HeapItem>; m: number }[] = [];
    for (const item of items.all()) {
      if (item.kind !== 'heap' || !wanted(item)) continue;
      const spot = spotOf(item);
      const m = item.where.at === 'hands' ? 0 : spot?.place === unit.place ? Math.hypot(spot.x - unit.pose.x, spot.z - unit.pose.z) : Infinity;
      if (m < AT_HAND_M) found.push({ heap: item, m });
    }
    return found.sort((a, b) => a.m - b.m).map(({ heap }) => heap);
  };
  const of = (stuff: string) => (heap: Readonly<HeapItem>) => heap.stuff === stuff;
  const kg = (unit: SmeltUnit, stuff: string) => heaps(unit, of(stuff)).reduce((sum, heap) => sum + heap.massKg, 0);
  /** Up to this much from one heap goes into the work. */
  const takeFrom = (heap: Readonly<HeapItem>, massKg: number): Taken => {
    const taken = Math.min(massKg, heap.massKg);
    // A handful left over goes with it.
    const all = heap.massKg - taken < 0.05;
    if (all) items.remove(heap.id, 'furnace');
    else items.change(heap.id, { massKg: heap.massKg - taken }, 'furnace');
    return { stuff: heap.stuff, massKg: all ? heap.massKg : taken, ...(heap.ore ? { ore: { ...heap.ore } } : {}) };
  };

  return {
    heaps, kg, takeFrom, of,
    /** This much of a stuff goes into the work, from as many heaps as it takes. */
    take(unit: SmeltUnit, stuff: string, massKg: number): number {
      let got = 0;
      while (got < massKg - 1e-6) {
        const heap = heaps(unit, of(stuff))[0];
        if (!heap) break;
        got += takeFrom(heap, massKg - got).massKg;
      }
      return got;
    },
    /** Something the work gives back lies on the ground, with what lies there already. */
    put(place: PlaceId, spot: Spot, stuff: string, massKg: number, make: { ore?: OreMake; iron?: Composition } = {}): void {
      if (!(massKg > 0.005)) return;
      const near = items.all().find((item): item is HeapItem => item.kind === 'heap' && item.stuff === stuff && !item.ore === !make.ore && !item.iron === !make.iron
        && item.where.at === 'floor' && item.where.place === place && Math.hypot(item.where.pose.x - spot.x, item.where.pose.z - spot.z) < POUR_M);
      const added = items.add({ kind: 'heap', stuff, massKg, ...make, where: { at: 'floor', place, pose: { ...spot, yaw: 0 } } }, 'furnace');
      if (!added.ok) console.error(`${stuff} was lost: ${added.why}`);
      else if (near) items.merge(added.id, near.id);
    },
    /** What the hands hold is set down beside the unit, each stuff in its own place. */
    setBeside(unit: SmeltUnit, heap: Readonly<HeapItem>, spot: Spot): void {
      const near = heaps(unit, of(heap.stuff)).find((one) => one.id !== heap.id);
      if (near && items.merge(heap.id, near.id).ok) return;
      items.move(heap.id, { at: 'floor', place: unit.place, pose: { ...spot, yaw: 0 } });
    },
  };
}
export type Bench = ReturnType<typeof createBench>;
