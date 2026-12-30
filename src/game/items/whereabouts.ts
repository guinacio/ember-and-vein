/** Where a thing is that the player needs and has not with them, in the words of somebody who saw it there. Pure rules. */
import type { Holder } from '../../contracts/building';
import type { Item } from '../../contracts/item';
import { SITE } from '../../contracts/site';

/** Higher over the floor than this (m), a thing hangs on a nail; and this near the wall the door is in (m), on that one. */
const HANGS_M = 0.5, AT_WALL_M = 0.3;

/** "hangs in the smithy, on the wall by the door", "lies on the tool rack". Null: on the player, or where it cannot be seen. */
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
  const hangs = where.place === 'smithy' && y > HANGS_M;
  return `${hangs ? 'hangs' : 'lies'} ${there}${hangs && Math.abs(z - SITE.door.minZ) < AT_WALL_M ? ', on the wall by the door' : ''}`;
}
