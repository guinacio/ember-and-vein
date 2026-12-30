/**
 * How rock takes the light (docs/02 §6.1 and §6.2). One material draws every wall, loose block and heap; what differs is in
 * the vertices. The pattern lives in the rock's own space, `rest`: chips that broke off at a slant, bands along the bed, seams
 * of ore, and between the blocks a crack. A lamp held low and to the side picks out the chips and a lamp straight on flattens them.
 */
import { Color, MeshStandardMaterial, Vector3, Vector4, type IUniform } from 'three';
import { PLANES } from '../../contracts/rock';
import { bumpGlsl, nearFlame, noiseGlsl, underRock } from '../glsl';
import { GROUND_IDS, GROUNDS, layerRow } from './grounds';
import { SITE } from '../../contracts/site';
import { rockChips, rockNoise, STEEPEST } from './noise';

/** Up out of the beds, which dip 12° to the south-east (docs/03 §2.1). */
export const BED_UP = new Vector3(Math.sin(0.2094) / Math.SQRT2, Math.cos(0.2094), Math.sin(0.2094) / Math.SQRT2);

const { bog } = SITE;
/** Longest distance to an edge that is kept (m); farther is as good as none. */
export const EDGE_FAR_M = 4;

const FORM = { band: 0, lump: 1, stain: 2 } as const;
const rows = GROUND_IDS.map((id) => GROUNDS[id]);
/** The table names colours as they are seen by daylight; the smithy's scene is lit as if they reflected this much of that. */
const REFLECTS = 0.62;

const vertexHead = /* glsl */ `
#include <common>
attribute vec3 rest;
attribute vec4 ground;
attribute vec4 edge;
varying vec3 vRest;
varying vec3 vGround;
varying vec2 vEdge;
flat varying int vRow;
flat varying int vPlane;
flat varying float vTone;`;
const vertexBody = /* glsl */ `
#include <begin_vertex>
vRest = rest;
vRow = int(ground.x + .5);
vGround = ground.yzw / 255.;
vEdge = vec2(edge.x * ${EDGE_FAR_M.toFixed(1)}, edge.y);
vPlane = int(edge.z * 65535. + .5);
vTone = edge.w * 65535. / 31.;`;

const fragmentHead = /* glsl */ `
#include <common>
varying vec3 vRest;
varying vec3 vGround;
varying vec2 vEdge;
flat varying int vRow;
flat varying int vPlane;
flat varying float vTone;
uniform sampler3D uNoise;
uniform sampler3D uChips;
uniform vec4 uBase[${rows.length}];
uniform vec4 uDark[${rows.length}];
uniform vec4 uSurf[${rows.length}];
uniform vec3 uOre[${rows.length}];
uniform vec4 uOreSurf[${rows.length}];
${noiseGlsl}${bumpGlsl}
struct Rock { vec3 colour; float rough; float metal; float glint; float height; vec3 slope; vec3 grain; };
/** Slope and tone of the chips. */
vec4 chipsAt(vec3 p) { vec4 c = texture(uChips, p); return vec4((c.rgb * 2. - 1.) * ${STEEPEST.toFixed(2)}, c.a); }
/** Where a pick has been, a hundred years ago: short furrows side by side, slanting down. They lie in the wall, whichever way that faces. */
float furrowAt(vec3 p, vec3 facing) {
  vec2 q = facing.x > max(facing.y, facing.z) ? p.zy : facing.z > facing.y ? p.xy : p.xz;
  const float laneM = .038, everyM = .23;
  vec2 at = vec2(dot(q, vec2(.42, .91)) / everyM, dot(q, vec2(.91, -.42)) / laneM);
  float lane = floor(at.y), along = at.x + fract(sin(lane * 12.99) * 437.58);
  float own = fract(sin(lane * 27.1 + floor(along) * 61.7) * 437.58), way = fract(along);
  // Each a little bowed, as a pick swings.
  float asideM = abs(fract(at.y) - .5 + (own - .75) * .5 + .7 * (way - .4) * (way - .4)) * laneM;
  return step(.5, own) * smoothstep(0., .2, way) * (1. - smoothstep(.2 + .4 * own, .4 + .5 * own, way)) * (1. - smoothstep(.0008, .006, asideM));
}
Rock rockAt(vec3 p) {
  vec4 surf = uSurf[vRow], oreSurf = uOreSurf[vRow];
  const vec3 up = vec3(${BED_UP.toArray().map((v) => v.toFixed(6)).join(', ')});
  // Ore and stains lie flat along the bed.
  vec3 flatly = p + up * dot(p, up) * 4. * surf.y;
  vec4 broad = texture(uNoise, p * .31);
  vec4 mid = texture(uNoise, flatly.zxy * 1.1);
  vec4 fine = texture(uNoise, p * 8.3);
  // Earth has no chips. Rock has large ones and small ones, whose edges the clouds bend.
  bool earth = uDark[vRow].w > .5;
  vec3 across = dFdx(p), down = dFdy(p);
  float pixelM = max(length(across), length(down));
  vec4 large = vec4(0., 0., 0., .5), small = large;
  float chip = .5;
  if (!earth) {
    vec3 bent = p + (broad.rgb - .5) * .06 + (fine.rgb - .5) * .003;
    large = chipsAt(bent * .93);
    small = chipsAt(bent.zxy * 4.3).yzxw;
    chip = small.a;
    // Held close these are larger than life, and blurred. There the stone is all grit, and what is large lies flatter.
    float close = 1. - smoothstep(.0006, .0024, pixelM);
    if (close > 0.) {
      vec4 grit = textureLod(uChips, bent.yzx * 21., max(0., log2(pixelM * ${(21 * 64).toFixed(1)})));
      large.xyz *= 1. - .5 * close;
      small = vec4(small.xyz * (1. - .35 * close) + (grit.zxy * 2. - 1.) * ${STEEPEST.toFixed(2)} * .7 * close, small.a + (grit.a - .5) * .8 * close);
    }
  }
  bool broken = vPlane == ${PLANES.indexOf('broken')}, bed = vPlane == ${PLANES.indexOf('bed')}, cut = vPlane == ${PLANES.indexOf('cut')};
  float fresh = broken || cut ? 1. : 0.;

  // Bedding: thin layers, a little wavy, seen edge-on in every face but the bed itself.
  float along = dot(p, up) + (broad.r - .5) * .05 + (mid.r - .5) * .012;
  float layer = texture(uNoise, vec3(along * surf.z * .15, .37, .71)).r * .65 + texture(uNoise, vec3(.13, along * surf.z * .47, .53)).g * .35;
  float band = smoothstep(.41, .52, layer);
  // Whole beds differ too, right through all their blocks.
  float bedTone = texture(uNoise, vec3(.61, along * .16, .27)).g;

  Rock rock;
  float shade = mix(.55 + (mid.g - .5) * .9, band, surf.y * .4) + (fine.r - .5) * .7 + (broad.g - .5) * .6 + (large.a - .5) * .5 + (small.a - .5) * .5;
  rock.colour = mix(uDark[vRow].rgb, uBase[vRow].rgb, clamp(shade, 0., 1.));
  // Veins of white quartz, which glitters and stands proud.
  float vein = uBase[vRow].w * smoothstep(.93, .97, 1. - 8. * abs(ev_vnoise(p * 2.3 + 7.) - .5)) * smoothstep(.45, .53, broad.g);
  rock.colour = mix(rock.colour, vec3(.37, .36, .33), vein);
  // An old face is dull with dust and lamp soot; a fresh break is paler and cleaner.
  rock.colour *= mix(.78 + .2 * broad.b, 1.15, fresh);
  // No two blocks weathered quite alike, though hardly to be told apart: a wall of clear tones looks laid by hand.
  rock.colour *= (.92 + .16 * vTone) * (.78 + .44 * smoothstep(.32, .68, bedTone));
  rock.rough = surf.x + (fine.g - .5) * .2 - (bed ? .06 : 0.);
  rock.metal = 0.;
  rock.glint = max(surf.w * (.35 + .65 * fresh), vein * .8);
  rock.slope = vec3(0.);
  if (earth) {
    // Worked out rather than read from the texture, whose facets would show in the slope.
    rock.height = ev_vnoise(flatly * 6.) * .009 + ev_vnoise(p * 19.) * .003 + (fine.r - .5) * .0016;
    // Turned over, it is all crumbs.
    if (broken) rock.height += (1. - abs(ev_vnoise(p * 47.) * 2. - 1.)) * .005 + ev_vnoise(p * 110.) * .002;
  } else {
    // Here the stone runs to grey, there to ochre.
    rock.colour *= mix(vec3(.94, 1., 1.06), vec3(1.08, .99, .87), smoothstep(.34, .66, broad.g));
    // A bed parts smoothly, an old joint has weathered, and a fresh break is all chips.
    float rugged = broken ? 1.35 : bed ? .5 : cut ? 1. : .8;
    rock.slope = (large.xyz * .32 + small.xyz * (.12 + .26 * smoothstep(.4, .62, broad.r))) * rugged;
    rock.height = (fine.r - .5) * .003 + vein * .004 + band * surf.y * (bed ? 0. : .0012);
    float hewn = cut ? smoothstep(.46, .56, broad.b) * (1. - smoothstep(.002, .006, pixelM)) : 0.;
    if (hewn > 0.) {
      float furrow = hewn * furrowAt(p, abs(cross(across, down)));
      rock.height -= furrow * .0035;
      rock.colour *= 1. + .12 * furrow;
    }
  }

  float share = vGround.x;
  if (share > .004) {
    float seam = oreSurf.w < .5 ? layer * .72 + mid.r * .28 : oreSurf.w < 1.5 ? mid.g * .6 + broad.g * .4 : 0.;
    if (oreSurf.w < 1.5) {
      // Cuts off just about 'share' of all rock: these lines follow how often the noise reaches a height.
      float level = oreSurf.w < .5 ? .565 - .19 * share : .62 - .23 * share;
      // In earth it is rust in the soil, with no edge to it.
      float edge = earth ? .045 : .012, ore = smoothstep(level - edge, level + edge, seam + (earth ? (fine.r - .5) * .09 : 0.));
      // Ore is not one colour: metal-grey where it is dense, red or black where it is earthy.
      vec3 dense = mix(uOre[vRow], vec3(.085, .08, .082), .75 * oreSurf.y / .55);
      if (earth) ore *= .8;
      rock.colour = mix(rock.colour, mix(uOre[vRow], dense, smoothstep(.42, .6, mid.g)) * (.55 + .9 * fine.r), ore);
      rock.colour = mix(rock.colour, uOre[vRow] * 1.1, (1. - ore) * share * .5 * smoothstep(.4, .7, mid.r));
      rock.rough = mix(rock.rough, oreSurf.x, ore);
      rock.metal = oreSurf.y * ore;
      rock.glint = mix(rock.glint, oreSurf.z, ore);
      rock.height += ore * (oreSurf.w > .5 ? .008 : .003);
    } else {
      // Rust runs down the face from the bed that holds it.
      float run = texture(uNoise, vec3(p.x * 2.1, p.y * .28, p.z * 2.1)).r;
      float rust = smoothstep(.62, .3, run) * smoothstep(0., .22, share);
      rock.colour = mix(rock.colour, uOre[vRow] * (.55 + .8 * fine.g), rust * .85);
    }
  }

  if (vRow == ${layerRow('bog')} && p.y > -.03) {
    // The skin of the bog, until somebody digs there: turf creeps in over its rim, and the hollows are black and wet.
    float inside = min(min(p.x - ${bog.minX.toFixed(1)}, ${bog.maxX.toFixed(1)} - p.x), min(p.z - ${bog.minZ.toFixed(1)}, ${bog.maxZ.toFixed(1)} - p.z));
    float rim = inside + (broad.r - .5) * 1.7 + (mid.g - .5) * .9 + (fine.r - .5) * .25;
    float black = 1. - smoothstep(.15, .9, rim), turf = 1. - smoothstep(.06, .24, rim);
    rock.colour *= 1. - .55 * black;
    if (turf > 0.) rock.colour = mix(rock.colour, mix(vec3(.022, .018, .009), vec3(.048, .05, .018), smoothstep(.25, .75, .5 * ev_vnoise(p * 31.) + .3 * ev_vnoise(p * 9.) + .4 * mid.b)), turf);
    rock.height += .012 * turf;
    // Shallow films follow the low seams of peat. Leave the rusty ore visible between them.
    float peat = smoothstep(.32, .66, .54 * mid.b + .26 * fine.g + .2 * ev_vnoise(p * 26.));
    float hollow = broad.g + (mid.r - .5) * .46 + (fine.a - .5) * .13;
    float pool = (1. - smoothstep(.348, .425, hollow)) * (1. - turf);
    rock.colour *= mix(vec3(.54, .66, .72), vec3(.98, .94, .83), peat);
    rock.colour = mix(rock.colour, vec3(.014, .016, .011), .72 * pool);
    rock.rough = mix(rock.rough, .26 + .12 * fine.r, pool);
    rock.height = mix(rock.height + .003 * peat, .001, pool);
  }

  // Between two blocks: a tight joint is a hair, lost here and there. One that the rock says is open is a dark gap, whose sides
  // have crumbled. Out of it no light comes back.
  if (!earth) {
    float off = vEdge.x + (chip - .5) * .006 + (fine.g - .5) * .005;
    float gapes = vEdge.y * (.7 + .3 * smoothstep(.36, .68, texture(uNoise, p * .57 + .3).g));
    float hair = .36 * smoothstep(.4, .62, mid.r) * (1. - smoothstep(.0004, .003, off));
    float crack = max(hair, .85 * gapes * (1. - smoothstep(.0004, .003 + .011 * gapes, off)));
    rock.colour *= 1. - crack;
    rock.rough = mix(rock.rough, 1., crack);
    rock.height -= .004 * crack;
  }

  float heat = vGround.z;
  if (heat > .01) {
    // A burnt face: reddened, sooty, and cracked all over.
    float crazed = smoothstep(.80, .97, mid.b) * heat;
    rock.colour = mix(rock.colour, rock.colour * vec3(1.15, .68, .55), heat * .7) * (1. - .55 * heat * broad.r) * (1. - .75 * crazed);
    rock.height -= crazed * .006;
    rock.rough = mix(rock.rough, 1., heat * .6);
  }
  float wet = vGround.y * smoothstep(.0, .35, vGround.y + (mid.r - .5) * .5);
  rock.colour *= 1. - .38 * wet;
  rock.rough = mix(rock.rough, .2 + .15 * fine.g, wet * .85);
  rock.height *= 1. - .35 * wet;
  rock.slope *= 1. - .25 * wet;
  rock.rough = clamp(rock.rough, .08, 1.);
  rock.grain = fine.rga - .5;
  rock.glint *= smoothstep(.86, .93, texture(uNoise, p.yzx * 4.7).a);
  return rock;
}`;

/** Every clone of it compiles to the same program and shares the same numbers. */
export function createRockMaterial(): MeshStandardMaterial {
  const uniforms: Record<string, IUniform> = {
    uNoise: { value: rockNoise() },
    uChips: { value: rockChips() },
    uBase: { value: rows.map((row) => {
      const { r, g, b } = new Color(row.base).multiplyScalar(REFLECTS);
      return new Vector4(r, g, b, row.veins01 ?? 0);
    }) },
    uDark: { value: rows.map((row) => {
      const { r, g, b } = new Color(row.dark).multiplyScalar(REFLECTS);
      // Earth, which has no cracks and no chips.
      return new Vector4(r, g, b, row.close ? 1 : 0);
    }) },
    uSurf: { value: rows.map((row) => new Vector4(row.roughness, row.bands01, row.bandsPerM, row.glint01)) },
    uOre: { value: rows.map((row) => new Color(row.ore.colour).multiplyScalar(REFLECTS)) },
    uOreSurf: { value: rows.map(({ ore }) => new Vector4(ore.roughness, ore.metalness, ore.glint01, FORM[ore.form])) },
  };
  // The rock begins a little before the old lining ends, in the same planes. A hair farther away, it leaves them to the lining.
  const material = new MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  material.name = 'rock';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', vertexHead).replace('#include <begin_vertex>', vertexBody);
    shader.fragmentShader = underRock(nearFlame(shader.fragmentShader))
      .replace('#include <common>', fragmentHead)
      .replace('#include <map_fragment>', 'Rock rock = rockAt(vRest);\ndiffuseColor.rgb = rock.colour;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(rock.rough, .16, rock.glint);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(rock.metal, rock.glint * .6);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
vec3 pixelX = dFdx(vRest), pixelY = dFdy(vRest);
// Seen along the face, slopes this small would only flicker.
float told = mix(.3, 1., smoothstep(.05, .5, abs(dot(normal, normalize(vViewPosition)))));
normal = ev_tilt(-vViewPosition, normal, vec2(dFdx(rock.height) + dot(rock.slope, pixelX), dFdy(rock.height) + dot(rock.slope, pixelY)) * told);
normal = normalize(normal + rock.glint * rock.grain * 1.6);`);
  };
  material.customProgramCacheKey = () => 'rock';
  return material;
}

/** Sawn or split timber: long grain along the piece's own y, which `rest` gives in metres. */
export function createTimberMaterial(colour: number, dark: number): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: colour, roughness: 0.9 });
  material.name = 'mine.timber';
  const uniforms = { uNoise: { value: rockNoise() }, uDark: { value: new Color(dark) } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rest;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRest = rest;
#ifdef USE_INSTANCING
vRest = rest * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + instanceMatrix[3].xyz;
#endif`);
    shader.fragmentShader = underRock(nearFlame(shader.fragmentShader))
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\nuniform sampler3D uNoise;\nuniform vec3 uDark;\n${bumpGlsl}`)
      .replace('#include <map_fragment>', /* glsl */ `
float grain = texture(uNoise, vRest * vec3(3.1, .16, 3.1)).r * .6 + texture(uNoise, vRest * vec3(11., .5, 11.)).g * .4;
float split = smoothstep(.62, .7, texture(uNoise, vRest * vec3(2.3, .1, 2.3) + .4).g);
// What is left of it from close by, when the broad grain is all blurred.
float fibre = texture(uNoise, vRest * vec3(41., 1.3, 41.)).r - .5;
diffuseColor.rgb = mix(uDark, diffuseColor.rgb, smoothstep(.3, .62, grain + .3 * fibre)) * (1. - .7 * split);`)
      .replace('#include <normal_fragment_maps>', 'normal = ev_bump(-vViewPosition, normal, grain * .004 - split * .006 + fibre * .0014, 1.);');
  };
  material.customProgramCacheKey = () => 'mine.timber';
  return material;
}
