/** What the drills have done, for their pages in the ledger (docs/06 §4.1): the metres they bored, and the rock that parted on their holes. */
import type { ItemId, ItemStore } from '../../contracts/item';

export function createDrillLog(items: ItemStore) {
  /** Which drills bored each hole. Lost on a reload, and with it a line on a page. */
  const bored = new Map<number, Set<ItemId>>();
  /** Bored since it was last written up (m). */
  const metres = new Map<ItemId, number>();

  const write = (id: ItemId) => {
    const by = metres.get(id), drill = items.get(id);
    metres.delete(id);
    if (!by || drill?.kind !== 'piece') return;
    const { record } = drill;
    items.change(id, { record: { ...record, uses: { ...record.uses, drilledM: (record.uses.drilledM ?? 0) + by } } });
  };

  return {
    /** Writes up all that was bored. */
    write: () => [...metres.keys()].forEach(write),
    bored(hole: number, drill: ItemId, stepM: number) {
      bored.set(hole, (bored.get(hole) ?? new Set()).add(drill));
      metres.set(drill, (metres.get(drill) ?? 0) + stepM);
    },
    /** The rock has parted through these holes. Gives the drills that bored them, each once. */
    parted(holes: readonly number[]): ItemId[] {
      const drills = new Set(holes.flatMap((hole) => [...(bored.get(hole) ?? [])]));
      for (const hole of holes) bored.delete(hole);
      for (const id of drills) write(id);
      return [...drills];
    },
    /** Every frame: one that has left the hands is written up. Not at every blow: each writing is news to everyone who watches the items. */
    update(inHands: ItemId | undefined) {
      for (const id of metres.keys()) if (id !== inHands) write(id);
    },
  };
}
