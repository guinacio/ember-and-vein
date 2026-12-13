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
      ['R', 'fetch a fresh bar'],
      ['I', 'inspect the piece in hand'],
      ['F2', 'cycle graphics quality'],
      ['F3', 'numbers'],
      ['Esc', 'release the mouse'],
    ],
  },
  {
    heading: 'At the anvil',
    controls: [
      ['Mouse', 'aim · hold Shift for precision'],
      ['1 / 2 / 3', 'light / medium / full power limit'],
      ['P', 'cycle outlines or hide guide'],
      ['F / H', 'toggle finish / change grip'],
      ['C', 'preview bevel, slope or trim'],
      ['Hold left mouse', 'wind up; release to strike'],
      ['Q or scroll / X', 'turn a quarter / flip over'],
      ['Right click', 'switch hammer face / cross-peen'],
      ['E', 'take the bar'],
    ],
  },
];
