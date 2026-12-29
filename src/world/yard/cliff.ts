/** The stone of the hill's face: one picture of rock, laid so that no place on the cliff looks like the next. */
import { DoubleSide, MeshStandardMaterial } from 'three';
import type { TextureSet } from '../textures';

const head = /* glsl */ `#include <common>
vec2 cliffHere, cliffThere, cliffDx, cliffDy;
float cliffTurn;
vec4 cliffOne(sampler2D map, vec2 at) { return textureGrad(map, at, cliffDx, cliffDy); }
vec4 cliffAt(sampler2D map) {
  vec4 seen = cliffOne(map, cliffTurn < 1. ? cliffHere : cliffThere);
  if (cliffTurn > 0. && cliffTurn < 1.) seen = mix(seen, cliffOne(map, cliffThere), cliffTurn);
  return seen;
}`;

/**
 * From place to place another part of the picture shows, and the one passes over into the next. A sharp border would show from
 * close by as a blot, wherever it ran. Two pictures laid over each other look dull, so the mixture gets back what contrast it lost.
 */
const lay = /* glsl */ `
{
  // The picture itself, far away and blurred, says where: that costs less than noise.
  float place = textureLod(map, vMapUv * .17, 5.).g * 70., part = floor(place);
  cliffDx = dFdx(vMapUv); cliffDy = dFdy(vMapUv);
  cliffHere = vMapUv + sin(vec2(3.1, 7.3) * part) * 5.;
  cliffThere = vMapUv + sin(vec2(3.1, 7.3) * (part + 1.)) * 5.;
  cliffTurn = smoothstep(.2, .8, place - part);
  vec4 seen = cliffAt(map), dull = textureLod(map, cliffHere, 6.);
  diffuseColor *= max(dull + (seen - dull) / length(vec2(cliffTurn, 1. - cliffTurn)), 0.);
}`;

export function cliffMaterial({ map, normalMap }: TextureSet): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, normalMap, vertexColors: true, side: DoubleSide });
  material.name = 'yard.cliff';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', head)
      .replace('#include <map_fragment>', lay)
      // Dark clefts are rough. A picture of its own for that is not worth its reading.
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * (.86 - .24 * sqrt(diffuseColor.g));')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(tbn * ((cliffAt(normalMap).xyz * 2. - 1.) * vec3(normalScale, 1.)));');
  };
  material.customProgramCacheKey = () => 'yard.cliff';
  return material;
}
