/**
 * How rock takes the light (docs/02 §6.1 and §6.2). One material draws every wall, loose block and heap; what differs is in
 * the vertices. The pattern lives in the rock's own space, `rest`: bands along the bed, seams of ore, and at each block's
 * outline a groove and a worn edge, which a lamp held low and to the side picks out and a lamp straight on flattens.
 */
import { Color, MeshStandardMaterial, Vector3, Vector4, type IUniform } from 'three';
import { PLANES } from '../../contracts/rock';
import { bumpGlsl, noiseGlsl } from '../glsl';
import { GROUND_IDS, GROUNDS } from './grounds';
import { rockNoise } from './noise';

/** Up out of the beds, which dip 12° to the south-east (docs/03 §2.1). */
export const BED_UP = new Vector3(Math.sin(0.2094) / Math.SQRT2, Math.cos(0.2094), Math.sin(0.2094) / Math.SQRT2);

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
varying vec3 vEdge;
flat varying int vRow;
flat varying int vPlane;
flat varying float vTone;`;
const vertexBody = /* glsl */ `
#include <begin_vertex>
vRest = rest;
vRow = int(ground.x + .5);
vGround = ground.yzw / 255.;
vEdge = vec3(edge.xy * ${EDGE_FAR_M.toFixed(1)}, edge.z);
int kind = int(edge.w * 65535. + .5);
vPlane = kind & 7;
vTone = float(kind >> 3) / 31.;`;

const fragmentHead = /* glsl */ `
#include <common>
varying vec3 vRest;
varying vec3 vGround;
varying vec3 vEdge;
flat varying int vRow;
flat varying int vPlane;
flat varying float vTone;
uniform sampler3D uNoise;
uniform vec4 uBase[${rows.length}];
uniform vec4 uDark[${rows.length}];
uniform vec4 uSurf[${rows.length}];
uniform vec3 uOre[${rows.length}];
uniform vec4 uOreSurf[${rows.length}];
${noiseGlsl}${bumpGlsl}
struct Rock { vec3 colour; float rough; float metal; float glint; float height; vec3 grain; };
Rock rockAt(vec3 p) {
  vec4 surf = uSurf[vRow], oreSurf = uOreSurf[vRow];
  const vec3 up = vec3(${BED_UP.toArray().map((v) => v.toFixed(6)).join(', ')});
  // Everything in the rock lies flat along its bed.
  vec3 flatly = p + up * dot(p, up) * 4. * surf.y;
  vec4 broad = texture(uNoise, p * .31);
  vec4 mid = texture(uNoise, flatly.zxy * 1.1);
  vec4 fine = texture(uNoise, p * 8.3);
  bool broken = vPlane == ${PLANES.indexOf('broken')}, bed = vPlane == ${PLANES.indexOf('bed')}, cut = vPlane == ${PLANES.indexOf('cut')};
  float fresh = broken || cut ? 1. : 0.;

  // Bedding: thin layers, a little wavy, seen edge-on in every face but the bed itself.
  float along = dot(p, up) + (broad.r - .5) * .05 + (mid.r - .5) * .012;
  float layer = texture(uNoise, vec3(along * surf.z * .15, .37, .71)).r * .65 + texture(uNoise, vec3(.13, along * surf.z * .47, .53)).g * .35;
  float band = smoothstep(.41, .52, layer);
  // Whole beds differ too, right through all their blocks.
  float bedTone = texture(uNoise, vec3(.61, along * .16, .27)).g;

  Rock rock;
  float shade = mix(.55 + (mid.g - .5) * 1.4, band, surf.y * .8) + (fine.r - .5) * .5 + (broad.g - .5) * .5;
  rock.colour = mix(uDark[vRow].rgb, uBase[vRow].rgb, clamp(shade, 0., 1.));
  // Veins of white quartz, which glitters and stands proud.
  float vein = uBase[vRow].w * smoothstep(.93, .97, 1. - 8. * abs(ev_vnoise(p * 2.3 + 7.) - .5)) * smoothstep(.45, .53, broad.g);
  rock.colour = mix(rock.colour, vec3(.37, .36, .33), vein);
  // An old face is dull with dust and lamp soot; a fresh break is paler and cleaner.
  rock.colour *= mix(.78 + .2 * broad.b, 1.15, fresh);
  // No two blocks weathered quite alike, though hardly to be told apart: a wall of clear tones looks laid by hand.
  rock.colour *= (.94 + .12 * vTone) * (.55 + .85 * smoothstep(.32, .68, bedTone));
  rock.rough = surf.x + (fine.g - .5) * .2 - (bed ? .06 : 0.);
  rock.metal = 0.;
  rock.glint = max(surf.w * (.35 + .65 * fresh), vein * .8);
  // The relief is worked out rather than read from the texture, whose facets would show in the slope.
  float lumps = ev_vnoise(flatly * 6.), pits = ev_vnoise(p * 19.);
  // Chipped stone: shallow scoops as wide as a hand, that meet in sharp ridges, here deep and there none; and grit on them.
  vec3 stone = p + up * dot(p, up) * surf.y * .9;
  float gravel = ev_vnoise(stone * 27.), grit = ev_vnoise(p * 58. + 5.), sand = ev_vnoise(p * 121.);
  vec3 scoops = ev_cells(stone * 6.2 + (vec3(lumps, pits, gravel) - .5) * vec3(1.1, .9, .35));
  float chips = scoops.x * scoops.x * (.25 + 1.1 * smoothstep(.3, .7, ev_vnoise(p * 2.7 + 21.))), flakes = gravel * .45 + grit * .35 + sand * .2;
  float coarse = broken ? 1.25 : cut ? 1. : .65;
  rock.height = lumps * .009 + pits * .003 + (fine.r - .5) * .0016 + vein * .004 + band * surf.y * (bed ? 0. : .0035);
  if (uDark[vRow].w < .5) {
    rock.height += coarse * (chips * .013 + gravel * .0065 + grit * .0034 + sand * .0014);
    // Dust and soot sit in the hollows; the ridges are rubbed clean, and no two chips broke through quite the same stone.
    rock.colour *= mix(1., .8 + .36 * smoothstep(.05, .6, chips), .3 + .5 * coarse) * (1. + (scoops.z - .5) * .16 * coarse);
    rock.colour *= .62 + .76 * flakes;
    // Here the stone runs to grey, there to ochre.
    rock.colour *= mix(vec3(.92, 1., 1.08), vec3(1.1, .99, .84), smoothstep(.34, .66, broad.g));
  }
  if (cut) {
    // Where a pick has been, a hundred years ago: short furrows, slanting down, in patches.
    vec3 stroke = vec3(dot(p, vec3(.62, .52, .59)), dot(p, vec3(-.35, .85, -.39)), dot(p, vec3(.7, -.03, -.71)));
    float furrow = smoothstep(.66, .8, ev_vnoise(stroke * vec3(38., 5.5, 38.))) * smoothstep(.42, .6, mid.r);
    rock.height -= furrow * .006;
    rock.colour *= 1. + .16 * furrow;
  }

  float share = vGround.x;
  if (share > .004) {
    float seam = oreSurf.w < .5 ? layer * .72 + mid.r * .28 : oreSurf.w < 1.5 ? mid.g * .6 + broad.g * .4 : 0.;
    if (oreSurf.w < 1.5) {
      // Cuts off just about 'share' of all rock: these lines follow how often the noise reaches a height.
      float level = oreSurf.w < .5 ? .565 - .19 * share : .62 - .23 * share;
      float ore = smoothstep(level - .012, level + .012, seam);
      // Ore is not one colour: metal-grey where it is dense, red or black where it is earthy.
      vec3 dense = mix(uOre[vRow], vec3(.085, .08, .082), .75 * oreSurf.y / .55);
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

  // The outline of the block. A tight joint is a hair, lost here and there; one that the rock says is open is a dark gap.
  float off = vEdge.x + (mid.g - .5) * .008 + (fine.g - .5) * .004 + uDark[vRow].w;
  float gapes = vEdge.z * (.7 + .3 * smoothstep(.34, .66, texture(uNoise, p * .57 + .3).g));
  float hair = .34 * smoothstep(.4, .62, texture(uNoise, p * .83 + .1).r);
  rock.height += .005 * gapes * smoothstep(0., .013, off);
  rock.colour *= mix(1. - max(hair, .85 * gapes), 1., smoothstep(.0004, .003 + .011 * gapes, off));

  float heat = vGround.z;
  if (heat > .01) {
    // A burnt face: reddened, sooty, and cracked all over.
    float crack = smoothstep(.80, .97, mid.b) * heat;
    rock.colour = mix(rock.colour, rock.colour * vec3(1.15, .68, .55), heat * .7) * (1. - .55 * heat * broad.r) * (1. - .75 * crack);
    rock.height -= crack * .006;
    rock.rough = mix(rock.rough, 1., heat * .6);
  }
  float wet = vGround.y * smoothstep(.0, .35, vGround.y + (mid.r - .5) * .5);
  rock.colour *= 1. - .38 * wet;
  rock.rough = mix(rock.rough, .2 + .15 * fine.g, wet * .85);
  rock.height *= 1. - .35 * wet;
  rock.rough = clamp(rock.rough, .08, 1.);
  rock.grain = fine.rga - .5;
  rock.glint *= smoothstep(.86, .93, texture(uNoise, p.yzx * 4.7).a);
  return rock;
}`;

/** Every clone of it compiles to the same program and shares the same numbers. */
export function createRockMaterial(): MeshStandardMaterial {
  const uniforms: Record<string, IUniform> = {
    uNoise: { value: rockNoise() },
    uBase: { value: rows.map((row) => {
      const { r, g, b } = new Color(row.base).multiplyScalar(REFLECTS);
      return new Vector4(r, g, b, row.veins01 ?? 0);
    }) },
    uDark: { value: rows.map((row) => {
      const { r, g, b } = new Color(row.dark).multiplyScalar(REFLECTS);
      // Where there are no cracks, every point is a metre from one.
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
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', fragmentHead)
      .replace('#include <map_fragment>', 'Rock rock = rockAt(vRest);\ndiffuseColor.rgb = rock.colour;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(rock.rough, .16, rock.glint);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(rock.metal, rock.glint * .6);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
// Seen along the face, slopes this small would only flicker.
normal = ev_bump(-vViewPosition, normal, rock.height, mix(.3, 1., smoothstep(.05, .5, abs(dot(normal, normalize(vViewPosition))))));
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
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\nuniform sampler3D uNoise;\nuniform vec3 uDark;\n${bumpGlsl}`)
      .replace('#include <map_fragment>', /* glsl */ `
float grain = texture(uNoise, vRest * vec3(3.1, .16, 3.1)).r * .6 + texture(uNoise, vRest * vec3(11., .5, 11.)).g * .4;
float split = smoothstep(.62, .7, texture(uNoise, vRest * vec3(2.3, .1, 2.3) + .4).g);
diffuseColor.rgb = mix(uDark, diffuseColor.rgb, smoothstep(.3, .62, grain)) * (1. - .7 * split);`)
      .replace('#include <normal_fragment_maps>', 'normal = ev_bump(-vViewPosition, normal, grain * .004 - split * .006, 1.);');
  };
  material.customProgramCacheKey = () => 'mine.timber';
  return material;
}
