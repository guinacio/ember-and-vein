/** DOM-free HUD logic and title card wording, testable in node. */

/** Wraps a DOM write so that it only happens when the value changes. */
export function onChange<T>(apply: (value: T) => void, initial: T): (value: T) => void {
  let last = initial;
  return (value) => {
    if (Object.is(value, last)) return;
    last = value;
    apply(value);
  };
}

/** Wind-up in whole percent steps, so that sub-pixel jitter costs no DOM writes. */
export function quantiseCharge(charge01: number | null): number | null {
  if (charge01 === null) return null;
  if (!Number.isFinite(charge01)) return 0;
  return Math.round(Math.min(1, Math.max(0, charge01)) * 100) / 100;
}

/** Longer remarks linger longer. */
export function remarkDurationMs(text: string): number {
  return Math.min(7500, Math.max(3000, 2200 + text.length * 55));
}

export interface ControlGroup {
  heading: string;
  controls: readonly (readonly [keys: string, action: string])[];
}

export const TITLE = {
  name: 'Ember & Vein',
  mood: 'A cold hearth, a bar of iron, and the long evening ahead.',
  /** The order of a first session, for a player who has read nothing else. */
  first: 'First light the hearth and heat a bar, then work it at the anvil. P picks a guide.',
  enter: 'Click to enter',
} as const;

/**
 * The title card's controls. `tests/readme-controls.test.ts` ties the keys in the first column to the README's
 * controls tables, so a key added to one must be added to the other.
 *
 * Directions, checked against the code: at the anvil the camera looks along -z with +x to its right, the horn is at
 * -x and the heel at +x (`contracts/anvil.ts`), so A slides the bar left toward the horn and D right toward the
 * heel; W (z -) pushes the bar away from the smith and S draws it toward them. At the hearth the wheel's
 * `deltaY > 0` (scrolling down, toward you) draws the bar back; scrolling up pushes it deeper again.
 */
export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    heading: 'In the smithy',
    controls: [
      ['W A S D / Mouse', 'walk / look'],
      ['E', 'use, take, set down'],
      ['E at the magnet', 'touch it to the bar; it lets go at hardening heat'],
      ['E at the tub / oil pot / plate', 'quench the piece / lay it on the temper plate'],
      ['Shift + E at the tub / oil pot', 'lay the piece in flat, all of it under'],
      ['Q at the tub / oil pot', 'dip only the tip, or all of it'],
      ['Scroll, at the tub / oil pot', 'down lifts the tip, up dips it deeper'],
      ['E at the vise / grindstone', 'clamp the piece / take it to the wheel'],
      ['Q at the rack', 'swap to the other steel while the piece is unworked'],
      ['Left mouse, in rhythm', 'pump at the bellows or the bar in the hearth'],
      ['Shift, at the hearth', 'look closer at the bar'],
      ['Scroll, at the hearth', 'down draws the bar back, up pushes it deeper'],
      ['Backspace twice', 'scrap the piece for fresh stock (the guide stays)'],
      ['I', 'inspect the piece in hand'],
      ['F2 / F3 / Esc', 'graphics quality / numbers / release the mouse'],
    ],
  },
  {
    heading: 'At the anvil',
    controls: [
      ['Mouse / Shift + mouse', 'aim along and across / fine aim'],
      ['Hold left mouse', 'wind up; release to strike'],
      ['1 / 2 / 3', 'light / medium / full power limit'],
      ['W / S', 'push the bar away from you / draw it toward you'],
      ['A / D', 'slide the bar along: left toward the horn, right toward the heel'],
      ['Scroll / Q', 'roll the bar / square it, then a quarter turn'],
      ['Hold right mouse + move', 'tilt the bar (mouse up raises the tong end)'],
      ['Hold Z / X', 'angle the hammer face with the mouse / level bar and hammer'],
      ['G', 'take the other end · hold to slide the tongs'],
      ['R / Hold V', 'face, peen across (draws), along (spreads) / sight down the bar'],
      ['P', 'cycle outlines or hide the guide'],
      ['F / H', 'mark finished or reopen / show or hide the grip'],
      ['C', 'cut preview: 1 bevel, 2 slope, 3 trim; click applies, right cancels'],
      ['E', 'lift the bar off'],
    ],
  },
  {
    heading: 'At the vise',
    controls: [
      ['Mouse', 'move the tool along the bar'],
      ['1 / 2 / 3 / 4', 'saw / file / drill / whetstones; again: file mode, bit, grit'],
      ['Hold (Shift +) left mouse', 'one stroke (Shift: bear down)'],
      ['A / D', 'loosen the jaws and slide the piece'],
      ['Q / X', 'quarter turn / over'],
      ['Wheel / Shift + wheel', 'tilt the file or stone, 5° / 1° a notch'],
      ['E', 'loosen the vise and take the piece'],
    ],
  },
  {
    heading: 'At the grindstone',
    controls: [
      ['Space, in a rhythm', 'tread the pedal'],
      ['Hold (Shift +) left mouse', 'press the piece to the wheel (Shift: harder)'],
      ['Mouse', 'move the piece across the wheel'],
      ['Wheel / Shift + wheel', 'tilt the piece, 5° / 1° a notch'],
      ['Q / X', 'quarter turn / over'],
      ['T', 'fill the trough: a wet wheel keeps the temper'],
      ['E', 'take the piece away'],
    ],
  },
];
