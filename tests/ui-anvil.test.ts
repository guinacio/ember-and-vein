import { describe, expect, it } from 'vitest';
import {
  centroid, fitCaption, fitOutlines, hammerLine, isTouching, lowestY, MIN_PATCH_PX, patchSpanPx, profileRadius,
  sightAlpha, SLICE_AXIS_X, SLICE_AXIS_Y, sliceX, sliceY, splitRuns, supportCaption,
} from '../src/ui/anvilDraw';

describe('anvil drawing helpers', () => {
  it('maps the tong axis to the fixed centre', () => {
    expect(sliceX(0)).toBe(SLICE_AXIS_X);
    expect(sliceY(0)).toBe(SLICE_AXIS_Y);
    expect(sliceX(0.012) - sliceX(-0.012)).toBeCloseTo(52.8);
  });
  it('splits runs at NaN pairs', () => {
    const n = NaN;
    expect(splitRuns([0, 0, 1, 0, n, n, 2, 0, 3, 0, 4, 0])).toEqual([[0, 4], [6, 12]]);
    expect(splitRuns([])).toEqual([]);
    expect(splitRuns([n, n, 1, 1])).toEqual([]);
  });
  it('tilts the hammer line, positive lowering the right', () => {
    const [, y0, , y1] = hammerLine({ x: 0, y: 0, halfWidth: 0.02, tiltRad: 0.2 });
    expect(y1).toBeGreaterThan(y0);
    expect(hammerLine({ x: 1, y: 2, halfWidth: 3, tiltRad: 0 })).toEqual([-2, 2, 4, 2]);
  });
  it('fits captions', () => {
    expect(fitCaption('AT AIM', 142)).toEqual({ text: 'AT AIM', size: 19 });
    const long = fitCaption('Lifted 4 mm off the step, nothing under the end', 142);
    expect(long.text.endsWith('\u2026')).toBe(true);
    expect(long.size).toBe(10);
    expect(long.text.length * long.size * 0.6).toBeLessThanOrEqual(142);
    const mid = fitCaption('Lifted 4 mm off', 142);
    expect(mid.size).toBeLessThan(19);
    expect(mid.text).toBe('Lifted 4 mm off');
  });
  it('caps how far the profile grows for the anvil', () => {
    expect(profileRadius(0.02, undefined)).toBe(0.02);
    expect(profileRadius(0.02, [NaN, -0.03])).toBe(0.03);
    expect(profileRadius(0.02, [-0.5])).toBeCloseTo(0.04);
    expect(profileRadius(0.02, [0.01, NaN])).toBe(0.02);
  });
  it('fits and centres outlines', () => {
    const fit = fitOutlines([[0, 0, 2, 0, 2, 1], [4, 0, 4, 2]], 100);
    expect(fit.cx).toBe(2);
    expect(fit.cy).toBe(1);
    expect(fit.zoom).toBe(25);
    expect(centroid([0, 0, 2, 2])).toEqual([1, 1]);
    expect(lowestY([0, -1, 0, 3, 0, 2])).toBe(3);
  });
  it('shades sight outlines toward the free end and classes touching', () => {
    expect(sightAlpha(0, 5)).toBeLessThan(sightAlpha(4, 5));
    expect(sightAlpha(4, 5)).toBe(1);
    expect(isTouching(0)).toBe(false);
    expect(isTouching(0.2)).toBe(true);
  });
  it('a line contact counts as touching, as the solver says (review #3)', () => {
    // Corner-down, or any roll off square: 1 mm of a 24 mm section, about 0.03.
    expect(isTouching(0.001 / 0.024)).toBe(true);
    expect(isTouching(1e-6)).toBe(true);
  });
  it('a zero-width contact patch is drawn at least MIN_PATCH_PX wide, centred (review #3)', () => {
    const [a, b] = patchSpanPx([0.002, 0.002]);
    expect(b - a).toBeCloseTo(MIN_PATCH_PX, 9);
    expect((a + b) / 2).toBeCloseTo(sliceX(0.002), 9);
    const wide = patchSpanPx([-0.01, 0.01]);
    expect(wide).toEqual([sliceX(-0.01), sliceX(0.01)]);
  });
  it('says what is under the aim in a line of its own (review #14)', () => {
    expect(supportCaption({ sighting: false, cutting: false, label: 'Lifted 7 mm off the face' })).toBe('Under the aim: Lifted 7 mm off the face');
    expect(supportCaption({ sighting: false, cutting: true, label: 'On the face' })).toBeNull();
    expect(supportCaption({ sighting: true, cutting: false, label: 'On the face' })).toMatch(/^Sighting/);
    expect(supportCaption({ sighting: false, cutting: false })).toBeNull();
  });
});
