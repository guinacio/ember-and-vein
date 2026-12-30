import { describe, expect, it } from 'vitest';
import { GUIDE_MARKS } from '../src/contracts/presentation';
import { HUD_CSS } from '../src/ui/styles';
import {
  adviceLine, BAND_H, BAND_Y, MARK_COLOURS, MARK_LEGEND, markRuns, stationAtAim, STRIP_H,
  centroid, fitCaption, fitOutlines, footprintHalfWidth, hammerLine, isTouching, lowestY, MIN_PATCH_PX, patchSpanPx,
  PEEN_EDGE_HALF_M, peenAlong, profileRadius,
  sightAlpha, SLICE_AXIS_X, SLICE_AXIS_Y, sliceX, sliceY, splitRuns, supportCaption,
  HOLE_RING_R, holeRings, kerfNotch, kerfShadeAtAim, stripX,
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
  it('draws the turned peen from its yaw: the full edge across the bar, only its bite along it (strike v2 B)', () => {
    const peen = { x: 0, y: 0, halfWidth: 0.016, tiltRad: 0, kind: 'peen' as const };
    expect(footprintHalfWidth(peen)).toBe(0.016);
    expect(footprintHalfWidth({ ...peen, yawRad: 0 })).toBe(0.016);
    expect(footprintHalfWidth({ ...peen, yawRad: Math.PI / 2 })).toBeCloseTo(PEEN_EDGE_HALF_M, 12);
    // Part way, between the two; the face ignores its yaw.
    const half = footprintHalfWidth({ ...peen, yawRad: Math.PI / 4 });
    expect(half).toBeLessThan(0.016);
    expect(half).toBeGreaterThan(PEEN_EDGE_HALF_M);
    expect(footprintHalfWidth({ ...peen, kind: 'face', halfWidth: 0.019, yawRad: Math.PI / 2 })).toBe(0.019);
    const [x0, , x1] = hammerLine({ ...peen, yawRad: Math.PI / 2 });
    expect(x1 - x0).toBeCloseTo(2 * PEEN_EDGE_HALF_M, 12);
    expect(peenAlong({ kind: 'peen', yawRad: Math.PI / 2 })).toBe(true);
    expect(peenAlong({ kind: 'peen', yawRad: 0 })).toBe(false);
    expect(peenAlong({ kind: 'peen' })).toBe(false);
    expect(peenAlong({ kind: 'face', yawRad: Math.PI / 2 })).toBe(false);
  });
  it('fits captions', () => {
    // Shown at half this size: small capitals lost their crossbars and read as "ΛT ΛIM".
    for (const text of ['At aim', 'End view']) expect(fitCaption(text, 142)).toEqual({ text, size: 25 });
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
    expect(supportCaption({ sighting: false, cutting: false, label: 'Lifted 7 mm off the anvil face' })).toBe('Under the aim: Lifted 7 mm off the anvil face');
    expect(supportCaption({ sighting: false, cutting: true, label: 'On the anvil face' })).toBeNull();
    expect(supportCaption({ sighting: true, cutting: false, label: 'On the anvil face' })).toMatch(/^Sighting/);
    expect(supportCaption({ sighting: false, cutting: false })).toBeNull();
  });
});

describe('the guide band (F1)', () => {
  const index = (name: (typeof GUIDE_MARKS)[number]) => GUIDE_MARKS.indexOf(name);

  it('sits on its own row under the strip and the power bar', () => {
    expect(BAND_Y).toBeGreaterThan(104);
    expect(BAND_Y + BAND_H).toBeLessThanOrEqual(STRIP_H);
  });

  it('joins neighbours with the same mark into one run and skips the handle', () => {
    const marks = [0, 0, 0, 2, 2, 1, 1, 1, 6, 6].map(Number);
    expect(markRuns(marks)).toEqual([
      { from: 3, to: 5, mark: 'thick' },
      { from: 5, to: 8, mark: 'done' },
      { from: 8, to: 10, mark: 'cut' },
    ]);
    expect(markRuns([])).toEqual([]);
    expect(markRuns([0, 0])).toEqual([]);
    // A mark outside the list reads as none, and a gap splits a run.
    expect(markRuns([99, index('thin'), 0, index('thin')])).toEqual([
      { from: 1, to: 2, mark: 'thin' },
      { from: 3, to: 4, mark: 'thin' },
    ]);
  });

  it('colours every mark but none, and the legend names each drawn mark once', () => {
    for (const mark of GUIDE_MARKS) expect(MARK_COLOURS[mark] === null).toBe(mark === 'none');
    expect(MARK_LEGEND.map((l) => l.mark).sort()).toEqual(GUIDE_MARKS.filter((m) => m !== 'none').sort());
    expect(new Set(Object.values(MARK_COLOURS)).size).toBe(GUIDE_MARKS.length);
  });

  it('finds the station under the aim', () => {
    const edges = [0, 0.25, 0.5, 0.75, 1];
    expect(stationAtAim(edges, 0)).toBe(0);
    expect(stationAtAim(edges, 0.3)).toBe(1);
    expect(stationAtAim(edges, 0.99)).toBe(3);
    expect(stationAtAim(edges, 1)).toBe(3);
    expect(stationAtAim([], 0.5)).toBe(0);
  });
});

// Regression (GPU harness, 2026-12-13): the guide legend showed in Freehand, with no guide, because its
// `display: flex` beat the `hidden` attribute the HUD sets.
describe('the guide legend and advice line', () => {
  it('stay hidden when the HUD hides them, whatever display their own rules set', () => {
    expect(HUD_CSS).toMatch(/\.ev-legend\[hidden\][^{]*\{[^}]*display:\s*none/);
    expect(HUD_CSS).toMatch(/\.ev-advice\[hidden\][^{]*\{[^}]*display:\s*none/);
  });
});

describe('the advice line, with a guide or without (round 4, item 2a)', () => {
  const edges = [0, 0.5, 1];
  it('shows the advice in Freehand too, uncoloured; never during a cut', () => {
    expect(adviceLine({ advice: 'A hair from parting here.', edges, aim: 0.3 })).toEqual({ text: 'A hair from parting here.', mark: 'none' });
    expect(adviceLine({ edges, aim: 0.3 })).toEqual({ text: '', mark: 'none' });
    expect(adviceLine({ advice: 'x', guideMarks: [1, 2], edges, aim: 0.7 })).toEqual({ text: 'x', mark: GUIDE_MARKS[2] });
    expect(adviceLine({ advice: 'x', guideMarks: [1, 2], edges, aim: 0.7, cut: { after: [], start: 0, trim: true, blocked: false, slope: 0 } }).text).toBe('');
  });
});

// docs/18 S1b, D1c: the kerf and the holes on the strip and the inset.
describe('the kerf and the holes on the strip', () => {
  // Four equal stations, a bar 10 mm tall (top 5, bottom -5), heights at 2 px per mm.
  const edges = [0, 0.25, 0.5, 0.75, 1];
  const top = [0.005, 0.005, 0.005, 0.004], bottom = [-0.005, -0.005, -0.005, -0.004];
  const y = (h: number) => 46 - h * 2000;

  it('places the strip x as the aim marker is placed', () => {
    expect(stripX(0)).toBe(4);
    expect(stripX(1)).toBe(796);
  });

  it('draws the kerf as a notch from the top, depth01 of the bar height at its station', () => {
    expect(kerfNotch({ edges, top, bottom }, y)).toBeNull();
    expect(kerfNotch({ edges, top, bottom, kerf: { at: 0.6, depth01: 0 } }, y)).toBeNull();
    const notch = kerfNotch({ edges, top, bottom, kerf: { at: 0.6, depth01: 0.25 } }, y)!;
    expect(notch.x).toBe(stripX(0.6));
    expect(notch.top).toBe(y(0.005));
    expect(notch.bottom).toBeCloseTo(y(0.005) + 0.25 * (y(-0.005) - y(0.005)), 9);
    // Through, the notch reaches the underside; over-full is clamped.
    expect(kerfNotch({ edges, top, bottom, kerf: { at: 0.9, depth01: 1.4 } }, y)!.bottom).toBe(y(-0.004));
  });

  it('draws a ring per hole, filled through, part-filled as deep as it goes', () => {
    expect(holeRings({ edges, top, bottom }, y)).toEqual([]);
    const rings = holeRings({
      edges, top, bottom,
      holes: [{ at: 0.1, through: true, depth01: 1 }, { at: 0.6, through: false, depth01: 0.3 }],
    }, y);
    expect(rings).toEqual([
      { x: stripX(0.1), y: y(0), r: HOLE_RING_R, fill01: 1 },
      { x: stripX(0.6), y: y(0), r: HOLE_RING_R, fill01: 0.3 },
    ]);
    // No larger than the bar is tall.
    const thin = holeRings({ edges, top: [0.001, 0.001, 0.001, 0.001], bottom: [-0.001, -0.001, -0.001, -0.001], holes: [{ at: 0.5, through: false, depth01: 0 }] }, y);
    expect(thin[0]!.r).toBeLessThan(HOLE_RING_R);
  });

  it('shades the "At aim" inset only with the aim on the kerf station', () => {
    expect(kerfShadeAtAim({ edges, aim: 0.6 })).toBe(0);
    expect(kerfShadeAtAim({ edges, aim: 0.6, kerf: { at: 0.6, depth01: 0.25 } })).toBe(0.25);
    expect(kerfShadeAtAim({ edges, aim: 0.6, kerf: { at: 0.7, depth01: 0.25 } })).toBe(0.25);
    expect(kerfShadeAtAim({ edges, aim: 0.6, kerf: { at: 0.8, depth01: 0.25 } })).toBe(0);
  });
});
