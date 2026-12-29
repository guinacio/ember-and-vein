/** What is carried without a hand of its own, and so can be taken along with full hands: the lamp and the basket. */
import type { Item, Where } from '../../contracts/item';

export interface Aside {
  to: Where;
  /** After "E — take the lamp". */
  how: string;
  /** Once it is there. `everyS`: not again for so long. */
  said: string;
  everyS: number;
}

/** The lamp's own place: in the left hand or on its hook, where it takes no room from a tool. */
export const LAMP_CARRIED: Where = { at: 'away', why: 'the lamp, in your other hand' };

const ASIDE: Readonly<Record<string, Aside>> = {
  lamp: { to: LAMP_CARRIED, how: 'in the other hand', said: 'You take the lamp. L hangs it up; hold L to hold it out.', everyS: 0 },
  basket: { to: { at: 'back' }, how: 'on your back', said: 'V — put what you hold in the basket, or take it out. Shift + V — set the basket down.', everyS: 600 },
};

export const asideOf = (item: Readonly<Item>): Aside | null => (item.kind === 'thing' ? ASIDE[item.thing] ?? null : null);
