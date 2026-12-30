/** A thing that is missed is said with where it is: two of three players had no axe, and it hung behind them (docs/06 §2.1). */
import { expect, it } from 'vitest';
import type { Item, Where } from '../src/contracts/item';
import type { Holder } from '../src/contracts/building';
import { whereabouts } from '../src/game/items/whereabouts';

const axe = (where: Where) => ({ id: 1, kind: 'thing', thing: 'axe', where }) as Item;
const floor = (x: number, y: number, z: number, place: 'smithy' | 'mine' = 'smithy'): Where => ({ at: 'floor', place, pose: { x, y, z, yaw: 0 } });
const rack = (id: string) => (id === 'rack' ? { name: 'Tool rack' } as Holder : undefined);

it('says where a thing hangs or lies, as somebody who saw it there would', () => {
  expect(whereabouts(axe(floor(0, 1.9, 2.3)), rack)).toBe('hangs in the smithy, on the wall by the door');
  expect(whereabouts(axe(floor(-1, 1.9, -2.2)), rack)).toBe('hangs in the smithy');
  expect(whereabouts(axe(floor(0, 0, 1)), rack)).toBe('lies in the smithy');
  expect(whereabouts(axe(floor(-1.4, 0, 6)), rack)).toBe('lies in the yard');
  expect(whereabouts(axe(floor(12, 0, 6.8)), rack)).toBe('lies in the mine');
  // The floor of a drift may be a man's height over the smithy's: nothing hangs there.
  expect(whereabouts(axe(floor(20, 1.4, 5, 'mine')), rack)).toBe('lies in the mine');
  expect(whereabouts(axe({ at: 'holder', holder: 'rack', slot: 0 }), rack)).toBe('is on the tool rack');
  expect(whereabouts(axe({ at: 'barrow' }), rack)).toBe('lies in the barrow');
});

it('says nothing of what is on the player, or where nobody can see it', () => {
  for (const where of [{ at: 'hands' }, { at: 'belt', slot: 0 }, { at: 'back' }, { at: 'basket' }, { at: 'away', why: 'under the hood' }] as Where[]) {
    expect(whereabouts(axe(where), rack)).toBeNull();
  }
  expect(whereabouts(axe({ at: 'holder', holder: 'gone', slot: 0 }), rack)).toBeNull();
});
