import { describe, expect, it } from 'vitest';
import { CONTROL_GROUPS, onChange, quantiseCharge, remarkDurationMs, TITLE } from '../src/ui/logic';

describe('onChange', () => {
  it('writes only when the value changes', () => {
    const writes: (string | null)[] = [];
    const set = onChange<string | null>((v) => writes.push(v), null);
    set(null);
    set('Take the bar');
    set('Take the bar');
    set(null);
    set(null);
    expect(writes).toEqual(['Take the bar', null]);
  });
});

describe('quantiseCharge', () => {
  it('keeps null, clamps and steps in whole percent', () => {
    expect(quantiseCharge(null)).toBeNull();
    expect(quantiseCharge(-1)).toBe(0);
    expect(quantiseCharge(2)).toBe(1);
    expect(quantiseCharge(Number.NaN)).toBe(0);
    expect(quantiseCharge(0.4231)).toBe(0.42);
    expect(quantiseCharge(0.4249)).toBe(quantiseCharge(0.4201));
  });
});

describe('remarkDurationMs', () => {
  it('lingers longer on longer lines, within bounds', () => {
    expect(remarkDurationMs('Hm.')).toBe(3000);
    expect(remarkDurationMs('x'.repeat(50))).toBeGreaterThan(remarkDurationMs('x'.repeat(30)));
    expect(remarkDurationMs('x'.repeat(1000))).toBe(7500);
  });
});

describe('title card', () => {
  it('lists every control', () => {
    const keys = CONTROL_GROUPS.flatMap((g) => g.controls.map(([k]) => k)).join('|');
    for (const key of ['W A S D', 'Mouse', 'E', 'Hold left mouse', 'Scroll / Q', 'X', 'G', 'Hold V', 'Hold Z', 'Hold right mouse', 'Backspace twice', 'F / H', 'P', 'Shift', 'R', 'F3', 'Esc']) {
      expect(keys).toContain(key);
    }
    expect(TITLE.name).toBe('Ember & Vein');
    expect(TITLE.enter).toBe('Click to enter');
  });
});
