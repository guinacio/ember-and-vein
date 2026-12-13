import { describe, expect, it } from 'vitest';
import { ACESFilmicToneMapping, HalfFloatType } from 'three';
import { LuminosityHighPassShader } from 'three/addons/shaders/LuminosityHighPassShader.js';
import {
  BLACKBODY_ANCHORS,
  blackbodyLutData,
  blackbodyLutU,
  blackbodyRGB,
  createBlackbodyLUT,
  luminance,
} from '../src/render/blackbody';
import {
  BLOOM_THRESHOLD,
  MAX_PIXEL_RATIO,
  PIXEL_BUDGET,
  TONE_EXPOSURE,
  TONE_MAPPING,
  peakChannelHighPass,
  pixelRatioFor,
} from '../src/render/pipeline';

/** What three's ACESFilmicToneMapping plus sRGB output shows for a linear colour, in 0..255. */
function onScreen({ r, g, b }: { r: number; g: number; b: number }): number[] {
  const s = TONE_EXPOSURE / 0.6;
  const input = [
    s * (0.59719 * r + 0.35458 * g + 0.04823 * b),
    s * (0.076 * r + 0.90834 * g + 0.01566 * b),
    s * (0.0284 * r + 0.13383 * g + 0.83777 * b),
  ];
  const [x, y, z] = input.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  const linear = [
    1.60475 * x! - 0.53108 * y! - 0.07367 * z!,
    -0.10208 * x! + 1.10813 * y! - 0.00605 * z!,
    -0.00327 * x! - 0.07276 * y! + 1.07602 * z!,
  ];
  return linear.map((v) => {
    const c = Math.min(1, Math.max(0, v));
    return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  });
}

const peak = (c: { r: number; g: number; b: number }) => Math.max(c.r, c.g, c.b);

describe('blackbodyRGB', () => {
  it('emits nothing at or below 720 K', () => {
    for (const k of [0, 293, 500, 700, 720]) {
      const c = blackbodyRGB(k);
      expect([c.r, c.g, c.b]).toEqual([0, 0, 0]);
    }
    expect(blackbodyRGB(Number.NaN).r).toBe(0);
  });

  it('hits every anchor exactly', () => {
    for (const [k, r, g, b] of BLACKBODY_ANCHORS) {
      const c = blackbodyRGB(k);
      expect(c.r).toBeCloseTo(r, 6);
      expect(c.g).toBeCloseTo(g, 6);
      expect(c.b).toBeCloseTo(b, 6);
    }
  });

  it('holds the white anchor above 1623 K', () => {
    expect(blackbodyRGB(1700)).toEqual(blackbodyRGB(1623));
  });

  it('is continuous and luminance increases monotonically', () => {
    let prev = 0;
    for (let k = 700; k <= 1700; k += 1) {
      const l = luminance(blackbodyRGB(k));
      expect(l).toBeGreaterThanOrEqual(prev);
      expect(l - prev).toBeLessThan(0.2);
      prev = l;
    }
  });

  it('stays red-dominant through cherry and orange, never bluer than green', () => {
    for (let k = 730; k <= 1623; k += 10) {
      const c = blackbodyRGB(k);
      expect(c.r).toBeGreaterThanOrEqual(c.g);
      expect(c.g).toBeGreaterThanOrEqual(c.b);
    }
  });

  it('writes into the provided object without allocating a new one', () => {
    const out = { r: 9, g: 9, b: 9 };
    expect(blackbodyRGB(1273, out)).toBe(out);
    expect(out.r).toBeCloseTo(1.21);
  });

  it('keeps cherry below the bloom threshold and forging heat above it', () => {
    expect(peak(blackbodyRGB(1073))).toBeLessThan(BLOOM_THRESHOLD);
    expect(peak(blackbodyRGB(1273))).toBeGreaterThan(BLOOM_THRESHOLD);
  });
});

describe('heat colour on screen', () => {
  // Regression: hot steel rendered salmon pink, so temperature could not be read from it.
  it.each([
    [750, '#1B0200'],
    [850, '#4A0501'],
    [1073, '#D62808'],
    [1273, '#FF841F'],
    [1373, '#FFB847'],
    [1473, '#FFE68A'],
    [1623, '#FFF8D6'],
  ])('shows %i K as doc 04 describes it (%s)', (kelvin, hex) => {
    expect(TONE_MAPPING).toBe(ACESFilmicToneMapping);
    const target = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    onScreen(blackbodyRGB(kelvin)).forEach((channel, i) => expect(Math.abs(channel - target[i]!)).toBeLessThan(12));
  });

  it('patches the bloom high pass that three ships', () => {
    const patched = peakChannelHighPass(LuminosityHighPassShader.fragmentShader);
    expect(patched).toContain('max( texel.r');
    expect(() => peakChannelHighPass('void main() {}')).toThrow();
  });
});

describe('blackbody LUT', () => {
  it('samples the function at evenly spaced temperatures', () => {
    const data = blackbodyLutData(11); // 700, 800, ... 1700
    expect(data[0]).toBe(0);
    const c = blackbodyRGB(1100);
    expect(data[4 * 4]).toBeCloseTo(c.r, 6);
    expect(data[4 * 4 + 1]).toBeCloseTo(c.g, 6);
  });

  it('maps temperatures to texel centres', () => {
    expect(blackbodyLutU(700)).toBeCloseTo(0.5 / 256, 9);
    expect(blackbodyLutU(1700)).toBeCloseTo(255.5 / 256, 9);
    expect(blackbodyLutU(100)).toBeCloseTo(0.5 / 256, 9);
  });

  it('is a shared 256x1 half-float texture', () => {
    const tex = createBlackbodyLUT();
    expect(tex.image.width).toBe(256);
    expect(tex.image.height).toBe(1);
    expect(tex.type).toBe(HalfFloatType);
    expect(createBlackbodyLUT()).toBe(tex);
  });
});

describe('render resolution', () => {
  it('follows the display on small canvases and stops at the pixel budget on large ones', () => {
    expect(pixelRatioFor(800, 450, 1)).toBe(1);
    expect(pixelRatioFor(2560, 1440, 1, 'High')).toBe(1);
    expect(pixelRatioFor(1600, 900, 1, 'Performance')).toBeCloseTo(.72);
    expect(pixelRatioFor(800, 450, 3)).toBe(MAX_PIXEL_RATIO);
    for (const [w, h, dpr] of [[1920, 1080, 1], [1536, 864, 1.25], [2560, 1440, 2]] as const) {
      expect(w * h * pixelRatioFor(w, h, dpr) ** 2).toBeLessThanOrEqual(PIXEL_BUDGET + 1);
    }
  });
});
