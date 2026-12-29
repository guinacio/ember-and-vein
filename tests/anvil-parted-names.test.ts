/** What the pieces of a bar that came apart are called (docs/04 §8.5). */
import { describe, expect, it } from 'vitest';
import { TOOL_PATTERNS, type BilletShape, type ToolPattern } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { partedNames, type CameApart } from '../src/core/stations/partedNames';
import { forge } from '../src/forge';
import { fit, HANDLE_TO, profile } from '../src/forge/patterns';

const PARTS: readonly ToolPattern[] = ['Wedge', 'Feather', 'Nail', 'Pin'];

/** A bar with the guide's own sections past its handle, drawn as long as its iron then is. */
function made(pattern: ToolPattern): BilletShape {
  const shape = forge.createStock(STOCK);
  for (let i = HANDLE_TO + 1; i < BILLET.stations; i++) {
    const { width, height } = profile(pattern, i);
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (i * BILLET.radial + j) * 2;
      shape.section[k] = shape.section[k]! * (width / STOCK.widthM);
      shape.section[k + 1] = shape.section[k + 1]! * (height / STOCK.thicknessM);
    }
    shape.ds[i] = (shape.ds[i]! * STOCK.widthM * STOCK.thicknessM) / (width * height);
  }
  return shape;
}
const beginsM = (shape: BilletShape) => shape.ds.subarray(0, HANDLE_TO + 1).reduce((a, b) => a + b, 0);
function apart(shape: BilletShape, guide: ToolPattern | null, atM: number, end: CameApart['end'], broke = false) {
  return partedNames({ shape, guide }, { atM, end, lengthM: end === 'tip' ? forge.lengthM(shape) - atM : atM, broke });
}

describe.each(PARTS)('%s, forged on the end of a bar', (guide) => {
  const shape = made(guide), from = beginsM(shape);
  it('is what falls when it is cut behind its shape, however long, and the rest is a bar again', () => {
    expect(fit(shape, guide)).toBeGreaterThan(0.95);
    expect(forge.lengthM(shape) - from).toBeGreaterThan(0.1);
    for (const behind of [0, 0.005, 0.05]) expect(apart(shape, guide, from - behind, 'tip')).toEqual({ falls: guide, stays: 'Bar' });
    // Even one shorter than a bar.
    const small = { ...shape, ds: shape.ds.map((ds) => ds * 0.2) };
    expect(apart(small, guide, beginsM(small) - 0.002, 'tip')).toEqual({ falls: guide, stays: 'Bar' });
  });
  it('is what stays when the smith holds it, and the stub that falls is stock or scrap', () => {
    expect(apart(shape, guide, from - 0.003, 'tang')).toEqual({ falls: 'Bar', stays: guide });
    expect(apart(shape, guide, 0.08, 'tang')).toEqual({ falls: null, stays: guide });
  });
  it('is no part when the cut runs into its shape, when it broke, or when it was hardly begun', () => {
    expect(apart(shape, guide, from + 0.02, 'tip')).toEqual({ falls: 'Bar', stays: null });
    expect(apart(shape, guide, from - 0.003, 'tip', true)).toEqual({ falls: 'Bar', stays: null });
    const stock = forge.createStock(STOCK);
    expect(apart(stock, guide, beginsM(stock) - 0.003, 'tip')).toEqual({ falls: 'Bar', stays: null });
  });
});

it('an end off anything else is a bar from 10 cm and scrap below', () => {
  for (const guide of [...TOOL_PATTERNS.filter((one) => !PARTS.includes(one)), null]) {
    const shape = guide ? made(guide) : forge.createStock(STOCK), long = forge.lengthM(shape);
    expect(apart(shape, guide, long - 0.01, 'tip'), `${guide}`).toEqual({ falls: null, stays: null });
    expect(apart(shape, guide, long - 0.099, 'tip'), `${guide}`).toEqual({ falls: null, stays: null });
    expect(apart(shape, guide, long - 0.101, 'tip'), `${guide}`).toEqual({ falls: 'Bar', stays: null });
  }
});
