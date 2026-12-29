import { describe, expect, it } from 'vitest';
import { CONTROL_GROUPS, controlsIn, onChange, quantiseCharge, remarkDurationMs, TITLE } from '../src/ui/logic';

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
  const keys = CONTROL_GROUPS.flatMap((g) => g.controls.map(([k]) => k)).join('|');
  const row = (heading: string, key: string) => CONTROL_GROUPS.find((g) => g.heading === heading)?.controls.find(([k]) => k === key);

  it('lists every control', () => {
    for (const key of [
      'W A S D', 'Mouse', 'E', 'Hold left mouse', 'Scroll / Q', 'X', 'G', 'Hold V', 'Hold Z', 'Hold right mouse', 'Backspace twice', 'F / H',
      'P', 'Shift', 'R', 'F3', 'Esc',
      'Q at the rack', 'E at the magnet', 'E at the tub / oil pot / plate', 'Shift + E', 'E at the vise / grindstone', 'Space, in a rhythm',
      'Wheel / Shift + wheel', 'T',
    ]) {
      expect(keys).toContain(key);
    }
    expect(TITLE.name).toBe('Ember & Vein');
    expect(TITLE.enter).toBe('Click to enter');
    for (const first of Object.values(TITLE.first)) expect(first).toMatch(/hearth/);
  });

  it('lists in each game the places that game has', () => {
    const headings = (mode: 'forge' | 'journey') => controlsIn(mode).map((g) => g.heading);
    expect(headings('forge')).toEqual(['In the smithy', 'At the anvil', 'At the vise', 'At the grindstone']);
    expect(headings('journey')).toEqual([
      'In the smithy', 'On your back and in your hands', 'At the anvil', 'At the furnace, the stone and the stump', 'At the vise', 'At the grindstone', 'In the hill',
    ]);
  });

  it('names no key that does nothing in that game', () => {
    const keysIn = (mode: 'forge' | 'journey') => controlsIn(mode).flatMap((g) => g.controls.map(([k]) => k));
    for (const key of ['Backspace twice', 'Q at the rack', 'C']) {
      expect(keysIn('forge')).toContain(key);
      expect(keysIn('journey')).not.toContain(key);
    }
    for (const key of ['Tab', 'T / B', 'L / Hold L']) {
      expect(keysIn('journey')).toContain(key);
      expect(keysIn('forge')).not.toContain(key);
    }
  });

  it('says which way each anvil key moves the bar, left and right as the camera sees them', () => {
    expect(row('At the anvil', 'A / D')![1]).toBe('slide the bar along: left toward the horn, right toward the heel');
    expect(row('At the anvil', 'W / S')![1]).toBe('push the bar away from you / draw it toward you');
  });

  it('says which way the hearth wheel goes', () => {
    expect(row('In the smithy', 'Scroll, at the hearth')![1]).toBe('down draws the bar back, up pushes it deeper');
  });

});
