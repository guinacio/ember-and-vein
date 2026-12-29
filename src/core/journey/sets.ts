/** Making the rest of a set to match the first one (docs/05 §6.1). It costs a bar and a stretch of the day. */
import type { PieceItem } from '../../contracts/item';
import { PARTS } from '../../contracts/stuff';
import { fit } from '../../forge/patterns';
import { cooled, hottestK } from '../../game/items/cooling';
import { firstOf, PART_OF, setFrom } from '../../game/tools/sets';
import type { AreaHost } from '../areas/area';
import { compositionOf, reading } from './pieces';

const HOURS = 2;
const COLD_K = 330;

export interface Sets {
  /** What `E` would do with this piece; null when it is not the first of a set. */
  prompt(item: Readonly<PieceItem>): string | null;
  make(item: Readonly<PieceItem>): void;
}

export function createSets(host: AreaHost): Sets {
  const { items } = host;
  /** A cold bar on a rack or the floor, nearest in make-up to the first: like goes with like. */
  const barFor = (first: Readonly<PieceItem>): Readonly<PieceItem> | null => {
    const p = compositionOf(first.piece).p;
    const bars = items.all().filter((item): item is PieceItem => item.kind === 'piece' && item.name === 'Bar' && !item.handle
      && (item.where.at === 'holder' || (item.where.at === 'floor' && item.where.place === 'smithy')) && hottestK(cooled(item.rest, host.clock.atH)) < COLD_K);
    return bars.sort((a, b) => Math.abs(compositionOf(a.piece).p - p) - Math.abs(compositionOf(b.piece).p - p))[0] ?? null;
  };
  const partOf = ({ name = '', piece }: Readonly<PieceItem>) => (piece.status.worked ? PART_OF[name] : undefined);

  return {
    prompt(item) {
      const part = partOf(item);
      if (!part) return null;
      const { name, massKg } = PARTS[part]!;
      const bar = barFor(item);
      const { count } = setFrom(part, items.massKg(item) + (bar ? items.massKg(bar) : 0));
      if (count === 0) return `There is not the iron of one ${name.toLowerCase()} in it (${massKg} kg)`;
      return bar && count > 1 ? `E — make ${count} to match it, from a bar and two hours` : `E — put it with the small parts`;
    },
    make(item) {
      const part = partOf(item);
      if (!part) return;
      const bar = barFor(item);
      if (bar && !host.forge.fire().lit) return host.say('It wants a fire in the hearth.');
      const quality = firstOf(reading(item), part, fit(item.piece.shape, item.piece.guide ?? 'Strap'));
      const iron = { ...compositionOf(item.piece) }, origin = item.piece.origin;
      const { count, leftKg } = setFrom(part, items.massKg(item) + (bar ? items.massKg(bar) : 0));
      if (count === 0) return;
      items.remove(item.id, 'forge');
      if (bar) items.remove(bar.id, 'forge');
      items.add({ kind: 'part', part, count, quality, where: { at: 'hands' } }, 'forge');
      const { x, y, z, yaw } = host.player;
      if (leftKg > 0.01) items.add({ kind: 'heap', stuff: 'scrap', massKg: leftKg, iron, ...(origin ? { origin } : {}), where: { at: 'floor', place: 'smithy', pose: { x, y, z, yaw } } }, 'forge');
      if (bar) host.rest(HOURS);
      host.say(count > 1 ? `${count} of them, like the first.` : 'One.');
    },
  };
}
