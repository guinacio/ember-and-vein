import { describe, expect, it } from 'vitest';
import {
  centroid, fitCaption, fitOutlines, hammerLine, isTouching, lowestY, profileRadius, sightAlpha, SLICE_AXIS_X,
  SLICE_AXIS_Y, sliceX, sliceY, splitRuns,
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
    expect(isTouching(0.05)).toBe(false);
    expect(isTouching(0.2)).toBe(true);
  });
});
