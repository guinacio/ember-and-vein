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
  enter: 'Click to enter',
} as const;

export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    heading: 'In the smithy',
    controls: [
      ['W A S D', 'walk'],
      ['Mouse', 'look'],
      ['E', 'use, take, set down'],
      ['Left mouse, in rhythm', 'pump at the bellows or hearth'],
      ['Shift', 'look closer at the bar in the hearth'],
      ['Backspace twice', 'scrap the piece for fresh stock'],
      ['Scroll, at the hearth', 'push the bar deeper or draw it back'],
      ['I', 'inspect the piece in hand'],
      ['F2', 'cycle graphics quality'],
      ['F3', 'numbers'],
      ['Esc', 'release the mouse'],
    ],
  },
  {
    heading: 'At the anvil',
    controls: [
      ['Mouse', 'aim along and across · hold Shift for precision'],
      ['W / S · A / D', 'move the bar across the face, away or toward you · slide it along, toward the horn or heel'],
      ['Scroll / Q', 'roll the bar / square it, then a quarter turn'],
      ['Hold right mouse', 'raise or lower the tong end'],
      ['Hold Z', 'angle the hammer face with the mouse'],
      ['X', 'level the bar and the hammer'],
      ['G', 'take the other end · hold to slide the tongs'],
      ['Hold V', 'sight down the bar'],
      ['R', 'switch hammer face / cross-peen'],
      ['1 / 2 / 3', 'light / medium / full power limit'],
      ['P', 'cycle outlines or hide guide'],
      ['F / H', 'toggle finish / change grip'],
      ['C', 'preview bevel, slope or trim'],
      ['Hold left mouse', 'wind up; release to strike'],
      ['E', 'take the bar'],
    ],
  },
];
