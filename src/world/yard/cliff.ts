/** The stone of the hill's face: one picture of rock, laid so that no place on the cliff looks like the next. */
import { DoubleSide, MeshStandardMaterial } from 'three';
import { noiseGlsl } from '../../render';
import type { TextureSet } from '../textures';

const head = /* glsl */ `#include <common>
${noiseGlsl}
vec2 cliffHere, cliffThere, cliffDx, cliffDy;
float cliffTurn;
/** The pictures are shared with stones that show little of them, and repeat as in a mirror. Within one tile they do not. */
vec4 cliffOne(sampler2D map, vec2 at) { return textureGrad(map, fract(at), cliffDx, cliffDy); }
vec4 cliffAt(sampler2D map) { return mix(cliffOne(map, cliffHere), cliffOne(map, cliffThere), cliffTurn); }`;

/** From place to place another part of the picture shows, and the one gives way to the next along its own dark clefts. */
const lay = /* glsl */ `
{
  float place = (ev_vnoise(vec3(vMapUv * .9, 3.)) * .7 + ev_vnoise(vec3(vMapUv * 2.3, 9.)) * .3) * 9., part = floor(place);
  cliffDx = dFdx(vMapUv); cliffDy = dFdy(vMapUv);
  cliffHere = vMapUv + sin(vec2(3.1, 7.3) * part) * 5.;
  cliffThere = vMapUv + sin(vec2(3.1, 7.3) * (part + 1.)) * 5.;
  vec4 here = cliffOne(map, cliffHere), there = cliffOne(map, cliffThere);
  cliffTurn = smoothstep(.25, .75, place - part - .6 * dot(here.rgb - there.rgb, vec3(1.)));
  diffuseColor *= mix(here, there, cliffTurn);
}`;

export function cliffMaterial({ map, normalMap, roughnessMap }: TextureSet): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, normalMap, roughnessMap, vertexColors: true, side: DoubleSide });
  material.name = 'yard.cliff';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', head)
      .replace('#include <map_fragment>', lay)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * cliffAt(roughnessMap).g;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(tbn * ((cliffAt(normalMap).xyz * 2. - 1.) * vec3(normalScale, 1.)));');
  };
  material.customProgramCacheKey = () => 'yard.cliff';
  return material;
}
