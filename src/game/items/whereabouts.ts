/** Where a thing is that the player needs and has not with them, in the words of somebody who saw it there. Pure rules. */
import type { Holder } from '../../contracts/building';
import type { Item } from '../../contracts/item';
import { SITE } from '../../contracts/site';

/** Higher over the floor than this (m), a thing hangs on a nail. */
const HANGS_M = 0.5;

/** "hangs in the smithy", "lies on the tool rack". Null: on the player, or where it cannot be seen. */
export function whereabouts(item: Readonly<Item>, holder: (id: string) => Readonly<Holder> | undefined): string | null {
  const { where } = item;
  if (where.at === 'barrow') return 'lies in the barrow';
  if (where.at === 'holder') {
    const name = holder(where.holder)?.name.toLowerCase();
    return name ? `is on the ${name}` : null;
  }
  if (where.at !== 'floor') return null;
  const { x, y, z } = where.pose;
  const there = where.place === 'mine' || x > SITE.hill.minX ? 'in the mine' : z < SITE.yard.minZ ? 'in the smithy' : 'in the yard';
  return `${where.place === 'smithy' && y > HANGS_M ? 'hangs' : 'lies'} ${there}`;
}
