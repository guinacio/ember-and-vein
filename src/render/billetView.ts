/**
 * The billet: forge-owned buffers shown with a patched MeshStandardMaterial.
 *
 * Per-vertex attributes aTempK / aScale / aDamage / aOxide are filled from per-station arrays via
 * `buffers.vertexStation`. The fragment shader adds blackbody emission that shines through the
 * cracks of a procedural mill-scale crust (cellular noise in billet space), darkens cold scaled
 * iron, and draws damage as dark fissures with a burnt sparkle when white hot.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  Vector4,
  type IUniform,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FINISH, MAX_HOLES } from '../contracts/workpiece';
import type { BilletMeshBuffers } from '../contracts/billet';
import type { BilletView, CreateBilletView } from '../contracts/world';
import { BILLET, TEMP_K } from '../contracts/constants';
import { blackbodyGlsl, createBlackbodyLUT } from './blackbody';
import { FINISH_LOOK, finishLadderGlsl, ladderArgs } from './finishLook';
import { createEdgeScratch, fillEdgeFactors } from './damageLook';
import { bumpGlsl, noiseGlsl } from './glsl';

/** `BilletMeshBuffers.vertexEdge` value of an end-cap vertex. */
const CAP_EDGE = 255;

/** Scales the blackbody curve; 1 keeps its calibration, so bare steel shows its true heat colour. */
const EMISSIVE_GAIN = 1;

/** Temper oxide film bands (docs/13 1.7): oxide01 -> sRGB hex of the interference colour. */
export const TEMPER_BANDS: ReadonlyArray<readonly [number, number]> = [
  [0.14, 0xeadca2], // pale straw
  [0.22, 0xd9b45c], // golden straw
  [0.3, 0xa9743c], // bronze
  [0.44, 0x7a3f74], // purple
  [0.56, 0x3f63ad], // blue
  [0.7, 0x6e8497], // grey-blue
];
/** The film ramps in over [TEMPER_IN.from, TEMPER_IN.to] and fades out over [TEMPER_OUT.from, TEMPER_OUT.to]. */
export const TEMPER_IN = { from: 0.1, to: 0.14 } as const;
export const TEMPER_OUT = { from: 0.85, to: 1.0 } as const;

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const bandLinear = (hex: number): [number, number, number] => [
  srgbToLinear(((hex >> 16) & 255) / 255),
  srgbToLinear(((hex >> 8) & 255) / 255),
  srgbToLinear((hex & 255) / 255),
];
const ramp = (a: number, b: number, x: number): number => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** Film strength 0..1: 0 when bright or scaled over. */
export function temperStrength(oxide01: number): number {
  return ramp(TEMPER_IN.from, TEMPER_IN.to, oxide01) * (1 - ramp(TEMPER_OUT.from, TEMPER_OUT.to, oxide01));
}

/** Linear film colour scaled by its strength (the tint to mix over the metal), or null when there is none. */
export function temperColour(oxide01: number): [number, number, number] | null {
  const k = temperStrength(oxide01);
  if (!(k > 0)) return null;
  let c = bandLinear(TEMPER_BANDS[0]![1]);
  for (let i = 1; i < TEMPER_BANDS.length; i++) {
    const t = ramp(TEMPER_BANDS[i - 1]![0], TEMPER_BANDS[i]![0], oxide01);
    const n = bandLinear(TEMPER_BANDS[i]![1]);
    c = [c[0] + (n[0] - c[0]) * t, c[1] + (n[1] - c[1]) * t, c[2] + (n[2] - c[2]) * t];
  }
  return [c[0] * k, c[1] * k, c[2] * k];
}

const f5 = (v: number): string => v.toFixed(5);
/** GLSL twin of temperStrength/temperColour, generated from the same table. */
export const temperGlsl = `
float ev_temperStrength(float x) {
  return clamp((x - ${f5(TEMPER_IN.from)}) / ${f5(TEMPER_IN.to - TEMPER_IN.from)}, 0.0, 1.0)
    * (1.0 - clamp((x - ${f5(TEMPER_OUT.from)}) / ${f5(TEMPER_OUT.to - TEMPER_OUT.from)}, 0.0, 1.0));
}
vec3 ev_temperColour(float x) {
  vec3 c = vec3(${bandLinear(TEMPER_BANDS[0]![1]).map(f5).join(', ')});
${TEMPER_BANDS.slice(1)
  .map((b, i) => {
    const a = TEMPER_BANDS[i]![0];
    return `  c = mix(c, vec3(${bandLinear(b[1]).map(f5).join(', ')}), clamp((x - ${f5(a)}) / ${f5(b[0] - a)}, 0.0, 1.0));`;
  })
  .join('\n')}
  return c;
}`;

/**
 * M5 x M6 (docs/11): how much of the temper film a face can show, 0..1. Temper colours are thin oxide films on
 * bright steel; over mill scale or forged black they cannot be seen. So only bare metal shows them: a filed, ground
 * or polished face, or a fresh cut (`fresh`: cut faces and trimmed ends). `finish` is the face's level as the shader
 * gets it (`aFinish`: the FinishLevel on the sides, -1 on the end caps, which only `fresh` makes bare).
 */
export function temperGate(finish: number, fresh: number): number {
  const bright = finish < -0.5 ? 0 : Math.min(1, Math.max(0, finish - FINISH.forged));
  return Math.max(Math.min(1, Math.max(0, fresh)), bright);
}

/** GLSL twin of temperGate. */
export const temperGateGlsl = `
float ev_temperGate(float finish, float fresh) {
  float bright = finish < -0.5 ? 0.0 : clamp(finish - ${FINISH.forged.toFixed(1)}, 0.0, 1.0);
  return max(clamp(fresh, 0.0, 1.0), bright);
}`;

export interface BilletUniforms {
  uBlackbodyLUT: IUniform;
  uTime: IUniform<number>;
  uEmissiveGain: IUniform<number>;
  /** M6: holes, billet-local. Entry xyz + radius; axis xyz + depth; how many are live. */
  uHoleEntry: IUniform<Vector4[]>;
  uHoleAxis: IUniform<Vector4[]>;
  uHoleCount: IUniform<number>;
  /** Base game: which way along the bar each hole lies, and its width over its length: 1 is round. */
  uHoleLong: IUniform<Vector4[]>;
}

export function createBilletMaterial(): { material: MeshStandardMaterial; uniforms: BilletUniforms } {
  const material = new MeshStandardMaterial({
    color: new Color(0.03, 0.028, 0.027),
    roughness: 0.7,
    metalness: 0.4,
  });
  const uniforms: BilletUniforms = {
    uBlackbodyLUT: { value: createBlackbodyLUT() },
    uTime: { value: 0 },
    uEmissiveGain: { value: EMISSIVE_GAIN },
    uHoleEntry: { value: Array.from({ length: MAX_HOLES }, () => new Vector4()) },
    uHoleAxis: { value: Array.from({ length: MAX_HOLES }, () => new Vector4()) },
    uHoleCount: { value: 0 },
    uHoleLong: { value: Array.from({ length: MAX_HOLES }, () => new Vector4(1, 0, 0, 1)) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aTempK;
attribute float aScale;
attribute float aDamage;
attribute float aEdge;
attribute float aOxide;
attribute float aCut;
attribute float aFresh;
attribute float aFinish;
varying float vFresh;
varying float vFinish;
varying float vCut;
varying float vTempK;
varying float vScale;
varying float vDamage;
varying float vEdge;
varying float vOxide;
varying vec3 vBilletPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTempK = aTempK;
vCut = aCut;
vFresh = aFresh;
vFinish = aFinish;
vScale = aScale;
vDamage = aDamage;
vEdge = aEdge;
vOxide = aOxide;
vBilletPos = position;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uBlackbodyLUT;
uniform float uTime;
uniform float uEmissiveGain;
uniform vec4 uHoleEntry[${MAX_HOLES}];
uniform vec4 uHoleAxis[${MAX_HOLES}];
uniform int uHoleCount;
uniform vec4 uHoleLong[${MAX_HOLES}];
varying float vFresh;
varying float vFinish;
varying float vCut;
varying float vTempK;
varying float vScale;
varying float vDamage;
varying float vEdge;
varying float vOxide;
varying vec3 vBilletPos;
${blackbodyGlsl}
${temperGlsl}
${temperGateGlsl}
${noiseGlsl}
${bumpGlsl}
${finishLadderGlsl}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
// M6: drilled holes are cut out of the surface; a bore tube (a child mesh) lines them.
for (int h = 0; h < ${MAX_HOLES}; h++) {
  if (h >= uHoleCount) break;
  vec3 hd = vBilletPos - uHoleEntry[h].xyz;
  float ht = dot(hd, uHoleAxis[h].xyz);
  vec3 hp = hd - uHoleAxis[h].xyz * ht;
  if (uHoleLong[h].w < 1.0) hp += uHoleLong[h].xyz * dot(hp, uHoleLong[h].xyz) * (uHoleLong[h].w - 1.0);
  if (ht > -0.0008 && ht < uHoleAxis[h].w + 0.0002 && dot(hp, hp) < uHoleEntry[h].w * uHoleEntry[h].w) discard;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// Mill-scale plates: cellular noise in billet space (~6 mm plates), with a finer flake layer.
vec3 bp = vBilletPos * vec3(150.0, 175.0, 175.0);
vec3 cellA = ev_cells(bp);
float plateEdge = cellA.y - cellA.x;               // 0 on a crack, grows toward plate centres
float crack = 1.0 - smoothstep(0.02, 0.08, plateEdge);
float flake = ev_vnoise(vBilletPos * 420.0);
float scaleCover = clamp(vScale * (1.0 - crack) * mix(0.75, 1.0, flake), 0.0, 1.0);
// Damage: transverse fissures (cells stretched across the bar), weighted toward the section's thin edge (vEdge),
// and a grainy burnt surface. vDamage is the damage as drawn: a crack is 0 below where it shows (drawnDamage).
vec3 cellD = ev_cells(vBilletPos * vec3(40.0, 260.0, 260.0) + 11.0);
float fissure = vDamage * vEdge * (1.0 - smoothstep(0.02, 0.09, cellD.y - cellD.x));
float grain = ev_vnoise(vBilletPos * 900.0);
// Cold look: dark blue-black scale over grey bare steel, dull where damaged.
// Kept dark and a little blue: bright metal picks up the firelight and reads as heat.
vec3 bareSteel = vec3(0.085, 0.092, 0.105) * mix(0.85, 1.1, flake);
vec3 scaleCol = vec3(0.022, 0.022, 0.026) * mix(0.7, 1.3, cellA.z);
diffuseColor.rgb = mix(bareSteel, scaleCol, scaleCover);
// Bare metal: player-cut faces (vFresh) and filed/ground/polished faces (vFinish) expose steel.
// vFinish is the stored finish level per face (0 scale, 1 forged, 2 filed, 3 ground, 4 polished; -1 on end caps).
// evBright (0..1) is the brightness of the bare finish BEFORE the heat fade: the cut satin on cut faces, or
// (finish - 1) / 3 on side faces. Other tracks (M5 temper colours) can gate on evBright / vFinish.
bool evCap = vFinish < -0.5;
float evBright = evCap ? vFresh : max(vFresh, clamp(vFinish - 1.0, 0.0, 3.0) / 3.0);
// Finish level used for the look; level 1 (forged, caps, cut faces) is exactly the old satin look.
float evF = evCap ? 1.0 : clamp(vFinish, 1.0, 4.0);
float fl = clamp(evF - 1.0, 0.0, 1.0);  // toward filed
float gl = clamp(evF - 2.0, 0.0, 1.0);  // toward ground
float pl = clamp(evF - 3.0, 0.0, 1.0);  // toward polished
float brushing = ev_vnoise(vBilletPos * vec3(29.,1540.,1540.));
// Filed: cross-hatch, marks at about +-30 degrees to the bar axis (long along the mark, fine across it).
float hw = vBilletPos.y + vBilletPos.z * 1.3;
vec2 hA = vec2(dot(vec2(vBilletPos.x, hw), vec2(.866, .5)), dot(vec2(vBilletPos.x, hw), vec2(-.5, .866)));
vec2 hB = vec2(dot(vec2(vBilletPos.x, hw), vec2(.866, -.5)), dot(vec2(vBilletPos.x, hw), vec2(.5, .866)));
float hatch = .5 * (ev_vnoise(vec3(hA.x * 70., hA.y * 1300., 3.)) + ev_vnoise(vec3(hB.x * 70., hB.y * 1300., 7.)));
// Ground: fine straight scratches across the bar (they vary quickly along its length).
float scratch = ev_vnoise(vec3(vBilletPos.x * 1900., hw * 45., 5.));
float brushF = mix(mix(mix(brushing, hatch, fl), scratch, gl), .5, pl);
// Filed faces show their file marks strongly, ground faces fine scratches, a polish almost none.
float brushAmp = mix(mix(mix(.22, .5, fl), .2, gl), .03, pl);
// Brightness per finish from FINISH_LOOK (render/finishLook.ts), relative to level 1, M0's cut satin.
float finLum = evLadder(evF, ${ladderArgs('albedo')}) / ${FINISH_LOOK[0]!.albedo.toFixed(3)};
vec3 satin = vec3(.46,.51,.57) * (.78 + .13*flake + brushAmp*brushF) * finLum;
float exposed = max(vFresh, fl) * (1. - smoothstep(600.,950.,vTempK));
diffuseColor.rgb = mix(diffuseColor.rgb, satin, exposed);
// Temper film: interference colour replaces most of the albedo, on bright metal only (filed, ground, polished or
// freshly cut: ev_temperGate); on scale or forged black it is lost. It fades out where the bar is hot enough for
// emission to dominate.
float temperT = ev_temperStrength(vOxide) * ev_temperGate(vFinish, vFresh) * (1.0 - smoothstep(600.0, 900.0, vTempK));
diffuseColor.rgb = mix(diffuseColor.rgb, ev_temperColour(vOxide) * 0.85, temperT * 0.85);
diffuseColor.rgb *= 1.0 - 0.85 * fissure;
diffuseColor.rgb *= 1.0 - 0.35 * vDamage * grain;
float finBump = mix(mix(mix(1., 1.3, fl), 1., gl), .04, pl);
float evHeight = mix(scaleCover * 0.6 + flake * 0.15, (.025*brushF+.035*flake) * finBump, exposed) - fissure;`,
      )
  .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(0.54 + grain * 0.13, 0.78, scaleCover) + 0.15 * fissure + 0.1 * vDamage;
float finRough = evLadder(evF, .32 + .10*grain, ${FINISH_LOOK[1]!.roughness.toFixed(3)} + .06*grain, ${FINISH_LOOK[2]!.roughness.toFixed(3)}, ${FINISH_LOOK[3]!.roughness.toFixed(3)});
roughnessFactor = mix(roughnessFactor, finRough, exposed);
roughnessFactor -= 0.15 * temperT * roughnessFactor;`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor = mix(mix(0.86, 0.2, scaleCover), evLadder(evF, ${ladderArgs('metalness')}), exposed) * (1.0 - 0.5 * fissure);
// Ground and polished faces show the room in them.
float evEnvBoost = mix(1., evLadder(evF, ${ladderArgs('envBoost')}), exposed);`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
radiance *= evEnvBoost;
#endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
normal = ev_bump(-vViewPosition, normal, evHeight, 0.0004);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 glow = blackbody(vTempK);
  // Cooler oxide flakes interrupt the bright surface without changing its heat hue.
  float oxide = smoothstep(.61,.82,flake) * smoothstep(.06,.24,plateEdge);
  glow *= 1.0 - .36 * oxide;
  // The crust glows dimmer than the steel beneath, so the cracks read as bright veins.
  float plateAtten = mix(0.45, 0.95, smoothstep(0.0, 0.7, crack + (1.0 - vScale)));
  float atten = mix(1.0, plateAtten, vScale);
  atten *= 1.0 - 0.52 * fissure;
  // Overheated steel throws a sparkle of white points as it burns.
  float burnHeat = smoothstep(${(TEMP_K.lemon - 30).toFixed(1)}, ${TEMP_K.white.toFixed(1)}, vTempK) * vDamage;
  float sparkle = step(0.985, ev_hash13(floor(vBilletPos * 600.0) + floor(uTime * 14.0)));
  totalEmissiveRadiance += glow * atten * uEmissiveGain + burnHeat * sparkle * vec3(6.0, 5.0, 3.5);
}`,
      );
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = max(.00006, fwidth(vCut));
      float mask = smoothstep(-edge,edge,vCut);
      outgoingLight = mix(outgoingLight, vec3(.84,.065,.027) + .13*outgoingLight, mask*.87);
      outgoingLight += vec3(1.,.63,.18)*(1.-smoothstep(.0,edge*1.25,abs(vCut)));
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'ev-billet-v8';
  return { material, uniforms };
}

/** The same surface seen from its other side, by its triangles and its normals. Changes and gives `geometry`. */
function insideOut(geometry: BufferGeometry): BufferGeometry {
  const index = geometry.index!, normal = geometry.getAttribute('normal');
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t);
    index.setX(t, index.getX(t + 2));
    index.setX(t + 2, a);
  }
  for (let v = 0; v < normal.count; v++) normal.setXYZ(v, -normal.getX(v), -normal.getY(v), -normal.getZ(v));
  return geometry;
}

export const createBilletView: CreateBilletView = (buffers: BilletMeshBuffers): BilletView => {
  const vertexCount = buffers.positions.length / 3;
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(buffers.positions, 3).setUsage(DynamicDrawUsage);
  const normal = new BufferAttribute(buffers.normals, 3).setUsage(DynamicDrawUsage);
  const temp = new BufferAttribute(new Float32Array(vertexCount).fill(TEMP_K.ambient), 1).setUsage(DynamicDrawUsage);
  const scale = new BufferAttribute(new Float32Array(vertexCount).fill(1), 1).setUsage(DynamicDrawUsage);
  const damage = new BufferAttribute(new Float32Array(vertexCount), 1).setUsage(DynamicDrawUsage);
  // Strike v2 phase C: how far each vertex is toward the thin edge of its section (render/damageLook.ts).
  const edge = new BufferAttribute(new Float32Array(vertexCount).fill(1), 1).setUsage(DynamicDrawUsage);
  const edgeScratch = createEdgeScratch(BILLET.stations);
  fillEdgeFactors(buffers.positions, buffers.vertexStation, edgeScratch, edge.array as Float32Array);
  geometry.setAttribute('aEdge', edge);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('aTempK', temp);
  geometry.setAttribute('aScale', scale);
  geometry.setAttribute('aDamage', damage);
  const oxide = new BufferAttribute(new Float32Array(vertexCount), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aOxide', oxide);
  const cut = new BufferAttribute(new Float32Array(vertexCount).fill(-1), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aCut', cut);
  const fresh = new BufferAttribute(buffers.fresh, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aFresh', fresh);
  // Surface finish per vertex: 0 (scale) on the sides until set, -1 on the end caps (they keep the cut-satin look).
  const finishAttr = new BufferAttribute(new Float32Array(vertexCount), 1).setUsage(DynamicDrawUsage);
  const finishArr = finishAttr.array as Float32Array;
  const vertexEdge = buffers.vertexEdge;
  for (let i = 0; i < vertexCount; i++) finishArr[i] = vertexEdge[i] === CAP_EDGE ? -1 : 0;
  geometry.setAttribute('aFinish', finishAttr);
  geometry.setIndex(new BufferAttribute(buffers.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const { material, uniforms } = createBilletMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = 'billet';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    uniforms.uTime.value = performance.now() / 1000;
  };

  // Bore tubes, one per possible hole: the inside wall seen through the hole. A blind hole has a floor at its
  // bottom (the tube's far end, +Y). Both face inward by their own triangles, not by the material's side: a side of its
  // own is a shader of its own, and that would be built in the middle of the first blow on the punch.
  const wall = new CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
  const floorGeometry = insideOut(mergeGeometries([wall, new CircleGeometry(1, 20).rotateX(-Math.PI / 2).translate(0, 1, 0)])!);
  const boreGeometry = insideOut(wall);
  boreGeometry.name = 'bore:open';
  floorGeometry.name = 'bore:floored';
  const boreMaterial = new MeshStandardMaterial({ color: new Color(0.05, 0.05, 0.055), roughness: 0.55, metalness: 0.7 });
  const bores = Array.from({ length: MAX_HOLES }, (_, h) => {
    const bore = new Mesh<BufferGeometry, MeshStandardMaterial>(boreGeometry, boreMaterial);
    bore.name = `billet:bore${h}`;
    bore.visible = false;
    // The bar's own surface decides what the reticle is on: a bore is never a raycast target (three's Raycaster
    // does not skip invisible children, and targeting raycasts the billet recursively).
    bore.raycast = () => {};
    bore.scale.setScalar(1e-5);
    mesh.add(bore);
    return bore;
  });
  const UP = new Vector3(0, 1, 0);
  const axisVec = new Vector3();
  const alongVec = new Vector3(), crossVec = new Vector3();
  const turn = new Matrix4();

  const station = buffers.vertexStation;
  const tempArr = temp.array as Float32Array;
  const scaleArr = scale.array as Float32Array;
  const damageArr = damage.array as Float32Array;
  const oxideArr = oxide.array as Float32Array;
  let previousPlanes: Float32Array | null = null;

  return {
    mesh,
    previewCut(planes) {
      if (previousPlanes === planes) return;
      previousPlanes = planes;
      if (!planes) cut.array.fill(-1);
      else for (let i = 0; i < vertexCount; i++) {
        const k = station[i] * 4;
        cut.setX(i, planes[k]*position.getX(i) + planes[k+1]*position.getY(i)
          + planes[k+2]*position.getZ(i) + planes[k+3]);
      }
      cut.needsUpdate = true;
    },
    markGeometryChanged() {
      fresh.needsUpdate = true;
      position.needsUpdate = true;
      normal.needsUpdate = true;
      fillEdgeFactors(buffers.positions, buffers.vertexStation, edgeScratch, edge.array as Float32Array);
      edge.needsUpdate = true;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    },
    setHeat(surfaceK, scale01, damage01) {
      for (let i = 0; i < vertexCount; i++) {
        const s = station[i]!;
        tempArr[i] = surfaceK[s] ?? TEMP_K.ambient;
        scaleArr[i] = scale01[s] ?? 0;
        damageArr[i] = damage01[s] ?? 0;
      }
      temp.needsUpdate = true;
      scale.needsUpdate = true;
      damage.needsUpdate = true;
    },
    setTemper(oxide01) {
      let changed = false;
      for (let i = 0; i < vertexCount; i++) {
        const v = oxide01[station[i]!] ?? 0;
        if (oxideArr[i] !== v) {
          oxideArr[i] = v;
          changed = true;
        }
      }
      if (changed) oxide.needsUpdate = true;
    },
    setHoles(holes) {
      const live = holes.slice(0, MAX_HOLES);
      uniforms.uHoleCount.value = live.length;
      bores.forEach((bore, h) => {
        const hole = live[h];
        bore.visible = !!hole && hole.depthM > 0;
        if (!hole) {
          bore.scale.setScalar(1e-5);
          return;
        }
        uniforms.uHoleEntry.value[h]!.set(...hole.entry, hole.radiusM);
        uniforms.uHoleAxis.value[h]!.set(...hole.axis, hole.depthM);
        bore.geometry = hole.through ? boreGeometry : floorGeometry;
        bore.position.set(...hole.entry);
        bore.quaternion.setFromUnitVectors(UP, axisVec.set(...hole.axis).normalize());
        const { along, longM = hole.radiusM } = hole;
        uniforms.uHoleLong.value[h]!.set(...(along ?? [1, 0, 0]), hole.radiusM / longM);
        if (along) bore.quaternion.setFromRotationMatrix(turn.makeBasis(alongVec.set(...along), axisVec, crossVec.crossVectors(alongVec, axisVec)));
        bore.scale.set(along ? longM : hole.radiusM, Math.max(1e-5, hole.depthM), hole.radiusM);
      });
    },
    setFinish(finish) {
      for (let i = 0; i < vertexCount; i++) {
        const e = vertexEdge[i]!;
        if (e !== CAP_EDGE) finishArr[i] = finish[station[i]! * BILLET.radial + e] ?? 0;
      }
      finishAttr.needsUpdate = true;
    },
  };
};
