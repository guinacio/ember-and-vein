/** The stone of the hill's face: one picture of rock, laid so that no place on the cliff looks like the next. */
import { DoubleSide, MeshStandardMaterial } from 'three';
import type { TextureSet } from '../textures';

const head = /* glsl */ `#include <common>
vec2 cliffHere, cliffThere, cliffDx, cliffDy;
float cliffTurn;
/** The pictures are shared with stones that show little of them, and repeat as in a mirror. Within one tile they do not. */
vec4 cliffOne(sampler2D map, vec2 at) { return textureGrad(map, fract(at), cliffDx, cliffDy); }
vec4 cliffAt(sampler2D map) {
  vec4 seen = cliffOne(map, cliffTurn < 1. ? cliffHere : cliffThere);
  if (cliffTurn > 0. && cliffTurn < 1.) seen = mix(seen, cliffOne(map, cliffThere), cliffTurn);
  return seen;
}`;

/** From place to place another part of the picture shows, and the one gives way to the next along its own dark clefts. */
const lay = /* glsl */ `
{
  // The picture itself, far away and blurred, says where: that costs less than noise.
  float place = textureLod(map, vMapUv * .17, 5.).g * 70., part = floor(place);
  cliffDx = dFdx(vMapUv); cliffDy = dFdy(vMapUv);
  cliffHere = vMapUv + sin(vec2(3.1, 7.3) * part) * 5.;
  cliffThere = vMapUv + sin(vec2(3.1, 7.3) * (part + 1.)) * 5.;
  vec4 here = cliffOne(map, cliffHere);
  cliffTurn = smoothstep(.35, .65, place - part - 1.6 * (here.g - .12));
  if (cliffTurn > 0.) here = mix(here, cliffOne(map, cliffThere), cliffTurn);
  diffuseColor *= here;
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
