/** Shared GLSL snippets for patched materials. */
import { ShaderChunk, type Material } from 'three';
import { SITE } from '../contracts/site';

/** Hashes, 3D value noise and 3D cellular (F1, F2) noise. */
export const noiseGlsl = /* glsl */ `
vec3 ev_hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float ev_hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float ev_vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = ev_hash13(i);
  float n100 = ev_hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = ev_hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = ev_hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = ev_hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = ev_hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = ev_hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = ev_hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z);
}
/** Returns (F1, F2, cell id hash). */
vec3 ev_cells(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  float id = 0.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = ev_hash33(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = o.x; }
    else if (d < f2) { f2 = d; }
  }
  return vec3(sqrt(f1), sqrt(f2), id);
}
`;

/** Bump-map style normal perturbation from a scalar height using screen derivatives, or from how much it rises to the next pixel each way. */
export const bumpGlsl = /* glsl */ `
vec3 ev_tilt(vec3 surfPos, vec3 surfNorm, vec2 dh) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
vec3 ev_bump(vec3 surfPos, vec3 surfNorm, float h, float strength) {
  return ev_tilt(surfPos, surfNorm, vec2(dFdx(h), dFdy(h)) * strength);
}
`;

/** Nearer than about this a flame's light rises no further (m). */
export const FLAME_R_M = 0.45;
/**
 * How much of a flame's light arrives this far from it, `decay` as in three. Carried a hand's breadth from a wall it would be
 * thirty times as bright there as across the room, and the picture would go white where an eye still sees the stone.
 */
export const flameFalloff = (distanceM: number, decay: number): number => (distanceM ** 2 + FLAME_R_M ** 2) ** (-decay / 2);
/** The same in a shader of three's. */
export function nearFlame(fragmentShader: string): string {
  const hard = '1.0 / max( pow( lightDistance, decayExponent ), 0.01 )', lights = ShaderChunk.lights_pars_begin;
  if (!lights.includes(hard)) throw new Error('How three lets light fall off changed: update nearFlame');
  return fragmentShader.replace('#include <lights_pars_begin>', lights.replace(hard, `pow( lightDistance * lightDistance + ${FLAME_R_M ** 2}, -.5 * decayExponent )`));
}
const { adit, bendX, hill } = SITE;
/**
 * Daylight goes into the hill from the adit's mouth: half of it is left at the bend, and next to none where the lining ends.
 * It counts in the scene that has a sun; the mine's own dark is lit for itself. A light that does not come so far is not worked out.
 */
export function underRock(fragmentShader: string): string {
  const sun = 'getDirectionalLightInfo( directionalLight, directLight );', falls = 'RE_Direct( directLight,', lights = ShaderChunk.lights_fragment_begin;
  if (!lights.includes(sun) || !lights.includes(falls)) throw new Error('How three adds up its suns changed: update underRock');
  return fragmentShader
    .replace('#include <lights_fragment_begin>', `#if NUM_DIR_LIGHTS > 0
float inX = cameraPosition.x - dot(viewMatrix[0].xyz, vViewPosition);
float day01 = mix(1., .5, smoothstep(${hill.minX.toFixed(2)}, ${bendX.toFixed(2)}, inX)) * mix(1., .24, smoothstep(${bendX.toFixed(2)}, ${adit.linedToX.toFixed(2)}, inX));
#endif
${lights.replace(sun, `${sun}\n\t\tdirectLight.color *= day01;\n\t\tdirectLight.visible = day01 > .3;`).replaceAll(falls, `if ( directLight.visible ) ${falls}`)}`)
    .replace('#include <aomap_fragment>', `#if NUM_DIR_LIGHTS > 0
reflectedLight.indirectDiffuse *= day01;
reflectedLight.indirectSpecular *= day01;
#endif
#include <aomap_fragment>`);
}
/** For a plain material that a flame comes near. */
export function byFlame<M extends Material>(material: M): M {
  material.onBeforeCompile = (shader) => void (shader.fragmentShader = nearFlame(shader.fragmentShader));
  material.customProgramCacheKey = () => 'by flame';
  return material;
}
