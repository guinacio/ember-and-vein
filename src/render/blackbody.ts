/**
 * Blackbody incandescence, calibrated so that each temperature reaches the screen in the colour
 * doc 04 §1 gives for it, after the pipeline's ACES filmic tone mapping at exposure 1.
 *
 * `blackbodyRGB` is pure (no three) so sparks, lights and tests can use it on the CPU;
 * `createBlackbodyLUT` bakes the same curve into a small half-float texture for shaders.
 */
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, ClampToEdgeWrapping } from 'three';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Below this the steel emits nothing visible. */
export const BLACKBODY_MIN_K = 720;

/**
 * [kelvin, r, g, b] in linear HDR units, ascending by kelvin. These are tone mapper *inputs*,
 * solved backwards from the on-screen colours, so they only hold with the pipeline's tone mapping.
 * tests/render.blackbody.test.ts checks the round trip.
 */
export const BLACKBODY_ANCHORS: readonly (readonly [number, number, number, number])[] = [
  [750, 0.031, 0.005, 0.001],
  [850, 0.097, 0.01, 0.001],
  [1073, 0.57, 0.033, 0.0012],
  [1173, 0.85, 0.065, 0.0015],
  [1273, 1.21, 0.136, 0.002],
  [1373, 1.8, 0.33, 0.008],
  [1473, 3.6, 1.0, 0.012],
  [1623, 7.2, 3.1, 0.17],
];

/** Range covered by the LUT texture. Temperatures above the top anchor hold its value. */
export const BLACKBODY_LUT_MIN_K = 700;
export const BLACKBODY_LUT_MAX_K = 1700;
export const BLACKBODY_LUT_SIZE = 256;

/**
 * Kelvin -> linear HDR RGB emission. Zero at or below 720 K, eases in to the 750 K anchor,
 * then interpolates each channel geometrically (log-linear) between anchors, which follows the
 * roughly exponential growth of Planck radiance far better than a straight lerp.
 * Writes into and returns `out` (no allocation when one is passed).
 */
export function blackbodyRGB(kelvin: number, out: RGB = { r: 0, g: 0, b: 0 }): RGB {
  const first = BLACKBODY_ANCHORS[0]!;
  const last = BLACKBODY_ANCHORS[BLACKBODY_ANCHORS.length - 1]!;
  if (!(kelvin > BLACKBODY_MIN_K)) {
    out.r = 0;
    out.g = 0;
    out.b = 0;
    return out;
  }
  if (kelvin < first[0]) {
    const t = (kelvin - BLACKBODY_MIN_K) / (first[0] - BLACKBODY_MIN_K);
    const s = t * t * (3 - 2 * t);
    out.r = first[1] * s;
    out.g = first[2] * s;
    out.b = first[3] * s;
    return out;
  }
  if (kelvin >= last[0]) {
    out.r = last[1];
    out.g = last[2];
    out.b = last[3];
    return out;
  }
  for (let i = 1; i < BLACKBODY_ANCHORS.length; i++) {
    const hi = BLACKBODY_ANCHORS[i]!;
    if (kelvin <= hi[0]) {
      const lo = BLACKBODY_ANCHORS[i - 1]!;
      const t = (kelvin - lo[0]) / (hi[0] - lo[0]);
      out.r = lo[1] * Math.pow(hi[1] / lo[1], t);
      out.g = lo[2] * Math.pow(hi[2] / lo[2], t);
      out.b = lo[3] * Math.pow(hi[3] / lo[3], t);
      return out;
    }
  }
  return out;
}

/** Rec. 709 luminance of a linear colour. */
export function luminance(c: RGB): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Texture coordinate for a temperature, matching the LUT layout (texel centres). */
export function blackbodyLutU(kelvin: number): number {
  const t = Math.min(1, Math.max(0, (kelvin - BLACKBODY_LUT_MIN_K) / (BLACKBODY_LUT_MAX_K - BLACKBODY_LUT_MIN_K)));
  return (t * (BLACKBODY_LUT_SIZE - 1) + 0.5) / BLACKBODY_LUT_SIZE;
}

/** Raw RGBA float samples of the LUT (exported for tests). */
export function blackbodyLutData(size = BLACKBODY_LUT_SIZE): Float32Array {
  const data = new Float32Array(size * 4);
  const c: RGB = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < size; i++) {
    const k = BLACKBODY_LUT_MIN_K + ((BLACKBODY_LUT_MAX_K - BLACKBODY_LUT_MIN_K) * i) / (size - 1);
    blackbodyRGB(k, c);
    data[i * 4] = c.r;
    data[i * 4 + 1] = c.g;
    data[i * 4 + 2] = c.b;
    data[i * 4 + 3] = 1;
  }
  return data;
}

let sharedLut: DataTexture | null = null;

/**
 * 256x1 RGBA half-float LUT over [700 K, 1700 K], linearly filtered (half floats are always
 * filterable in WebGL2). Sample with `blackbodyGlsl` below. Shared: create once, never dispose.
 */
export function createBlackbodyLUT(): DataTexture {
  if (sharedLut) return sharedLut;
  const src = blackbodyLutData();
  const half = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) half[i] = DataUtils.toHalfFloat(src[i]!);
  const tex = new DataTexture(half, BLACKBODY_LUT_SIZE, 1, RGBAFormat, HalfFloatType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.name = 'blackbodyLUT';
  tex.needsUpdate = true;
  sharedLut = tex;
  return tex;
}

/** GLSL helper; declare `uniform sampler2D uBlackbodyLUT;` alongside it. */
export const blackbodyGlsl = /* glsl */ `
vec3 blackbody(float tempK) {
  float t = clamp((tempK - ${BLACKBODY_LUT_MIN_K.toFixed(1)}) / ${(BLACKBODY_LUT_MAX_K - BLACKBODY_LUT_MIN_K).toFixed(1)}, 0.0, 1.0);
  float u = (t * ${(BLACKBODY_LUT_SIZE - 1).toFixed(1)} + 0.5) / ${BLACKBODY_LUT_SIZE.toFixed(1)};
  return texture2D(uBlackbodyLUT, vec2(u, 0.5)).rgb * step(${BLACKBODY_MIN_K.toFixed(1)}, tempK);
}
`;
