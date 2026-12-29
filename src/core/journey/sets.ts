/** Making the rest of a set to match the first one (docs/05 §6.1). It costs a bar, or a heavy first, and a stretch of the day. */
import type { Composition, Origin, PieceItem } from '../../contracts/item';
import { PARTS } from '../../contracts/stuff';
import { fit } from '../../forge/patterns';
import { cooled, hottestK } from '../../game/items/cooling';
import { firstOf, mixed, PART_OF, setFrom, unlike } from '../../game/tools/sets';
import type { AreaHost } from '../areas/area';
import { compositionOf, madeOf, reading } from './pieces';

const HOURS = 2;
const COLD_K = 330;
/** Less iron than this is hammer scale (kg). */
const CRUMB_KG = 1e-3;

export interface Sets {
  /** What `E` would do with this piece; null when it is not the first of a set. */
  prompt(item: Readonly<PieceItem>): string | null;
  make(item: Readonly<PieceItem>): void;
}

/** The player made it, and it is the first of a set by its name. */
const partOf = ({ name = '', piece }: Readonly<PieceItem>): string | undefined => (piece.status.worked ? PART_OF[name] : undefined);
export const isFirst = (item: Readonly<PieceItem>): boolean => partOf(item) !== undefined;

/** What would come of a first piece here and now. */
interface Plan {
  part: string;
  count: number;
  leftKg: number;
  /** The bar that goes into it, when one makes the set bigger. */
  bar: Readonly<PieceItem> | null;
  /** The make-up of all of it, and whether the bar changed that. */
  iron: Composition;
  mix: boolean;
  origin: Origin | undefined;
}

export function createSets(host: AreaHost): Sets {
  const { items } = host;
  const isBar = (item: Readonly<PieceItem>) => item.name === 'Bar' && !item.handle
    && (item.where.at === 'holder' || (item.where.at === 'floor' && item.where.place === 'smithy')) && hottestK(cooled(item.rest, host.clock.atH)) < COLD_K;

  const planFor = (first: Readonly<PieceItem>): Plan | null => {
    const part = partOf(first);
    if (!part) return null;
    const ownKg = items.massKg(first), own = compositionOf(first.piece);
    const alone = setFrom(part, ownKg);
    /** Like goes with like: of the cold bars that make more of it, the one nearest in make-up. */
    let bar: Plan['bar'] = null, apart = Infinity;
    for (const item of items.all()) {
      if (item.kind !== 'piece' || !isBar(item) || setFrom(part, ownKg + items.massKg(item)).count <= alone.count) continue;
      const far = unlike(own, compositionOf(item.piece));
      if (far < apart) [bar, apart] = [item, far];
    }
    if (!bar) return { part, ...alone, bar, iron: own, mix: false, origin: first.piece.origin };
    const barKg = items.massKg(bar);
    return {
      part, ...setFrom(part, ownKg + barKg), bar, iron: mixed(own, ownKg, compositionOf(bar.piece), barKg), mix: apart > 1,
      origin: (barKg > ownKg ? bar : first).piece.origin,
    };
  };
  /** One piece that is already made is only put away. Anything more is forging. */
  const forges = ({ count, bar }: Plan) => count > 1 || bar !== null;

  return {
    prompt(item) {
      const plan = planFor(item);
      if (!plan) return null;
      const { part, count, bar, leftKg, mix } = plan;
      const { name, massKg } = PARTS[part]!;
      if (count === 0) return `There is not the iron of one ${name.toLowerCase()} in it (${massKg} kg)`;
      return [
        !forges(plan) ? 'E — put it with the small parts' : bar ? `E — make ${count} to match it, from a bar and two hours` : `E — make ${count} of it, in two hours`,
        ...(leftKg >= 0.05 ? [`${leftKg.toFixed(1)} kg of scrap`] : []),
        ...(mix ? ['the bar is not the same iron: they will be a mix'] : []),
      ].join('   ·   ');
    },
    make(item) {
      const plan = planFor(item);
      if (!plan || plan.count === 0) return;
      const { part, count, bar, leftKg, iron, mix, origin } = plan;
      if (forges(plan) && !host.forge.fire().lit) return host.say('It wants a fire in the hearth.');
      const quality = firstOf(reading(madeOf(item, iron), host.clock.atH), part, fit(item.piece.shape, item.piece.guide ?? 'Strap'));
      items.remove(item.id, 'forge');
      if (bar) items.remove(bar.id, 'forge');
      items.add({ kind: 'part', part, count, quality, where: { at: 'hands' } }, 'forge');
      const { x, y, z, yaw } = host.player;
      if (leftKg > CRUMB_KG) items.add({ kind: 'heap', stuff: 'scrap', massKg: leftKg, iron: { ...iron }, ...(origin ? { origin } : {}), where: { at: 'floor', place: 'smithy', pose: { x, y, z, yaw } } }, 'forge');
      if (forges(plan)) host.rest(HOURS);
      host.say(count === 1 ? 'One.' : mix ? `${count} of them, shaped like the first. The iron is a mix.` : `${count} of them, like the first.`);
    },
  };
}
