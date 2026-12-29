/** What the player's own pieces are called, and which of its kind each is: their pages in the ledger (docs/06 §4.1). */
import type { ItemId, PieceItem } from '../../contracts/item';
import { fit } from '../../forge/patterns';
import { called, nameFor } from '../../game/tools/edge';
import type { AreaHost } from '../areas/area';
import { reading } from './pieces';
import type { JourneyState, Made } from './state';

/** Everything that was done to its shape. */
const workOn = ({ record }: Readonly<PieceItem>): number => record.blows + record.dressings;

export interface Naming {
  /**
   * Pieces that came out of the forge are named by what they have become. Once a frame: the forge writes what a piece is
   * after it has moved. `reforged`: hears of each that was worked.
   */
  settle(reforged: (id: ItemId) => void): void;
}

export function createNaming({ items, clock }: Pick<AreaHost, 'items' | 'clock'>, state: Pick<JourneyState, 'made'>): Naming {
  const pageOf = (id: ItemId): Made | undefined => state.made.find((one) => one.id === id);
  /** Out of the forge since the last frame. */
  const forged = new Set<ItemId>();
  /** Every piece's name as it last was: a change of it is seen by this. */
  const names = new Map(items.all().flatMap((item) => (item.kind === 'piece' ? [[item.id, item.name] as const] : [])));

  /** A piece has its page from the moment it has a name of its own, whoever gave it. */
  const enter = (item: Readonly<PieceItem>) => {
    const { id, name = 'Bar' } = item, had = pageOf(id);
    if (name === 'Bar') {
      if (had) state.made.splice(state.made.indexOf(had), 1);
      return;
    }
    const page = had ?? { id, name: '', nth: 0 };
    if (page.name !== name) Object.assign(page, { name, nth: 1 + Math.max(0, ...state.made.filter((one) => one.name === name).map((one) => one.nth)) });
    page.worked = workOn(item);
    if (!had) state.made.push(page);
  };
  items.subscribe(({ type, item, from }) => {
    if (item.kind !== 'piece') return;
    if (type === 'moved' && from?.at === 'live') forged.add(item.id);
    if (type !== 'added' && type !== 'changed') return;
    // What is parted under its guide comes with its name (`stations/partedNames.ts`). Salvage and parcels are nobody's work here.
    if (type === 'added' ? item.piece.status.worked : names.get(item.id) !== item.name) enter(item);
    names.set(item.id, item.name);
  });

  return {
    settle(reforged) {
      for (const id of forged) {
        const item = items.get(id);
        if (item?.kind !== 'piece' || item.where.at === 'live' || !item.piece.status.worked) continue;
        reforged(id);
        // Only heated, or parted and not struck since: it is still what it was.
        if (pageOf(id)?.worked === workOn(item)) continue;
        const { guide, shape } = item.piece;
        const name = called(nameFor(reading(item, clock.atH), item.name), guide, guide ? fit(shape, guide) : 0);
        if (name === item.name) enter(item);
        else items.change(id, { name });
      }
      forged.clear();
    },
  };
}
