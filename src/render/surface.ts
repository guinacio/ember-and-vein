/**
 * Painterly surface patch for static MeshStandardMaterials (doc 02 §3.2, §4.2):
 * - analytic forge-glow bounce: warm, unshadowed, wrapped light from the fire that breathes with it
 * - soot: darkens albedo around the hearth hood and up into the rafters
 * - height AO: vertical faces darken toward the floor so props sit on the ground
 */
import { Color, Vector3, type IUniform, type Material, type MeshStandardMaterial } from 'three';

export interface SurfaceUniforms {
  /** World position of the fire. */
  uForgePos: IUniform<Vector3>;
  /** Linear radiant colour * power of the fire bounce (0 when unlit). */
  uForgeColor: IUniform<Color>;
  /** Soot ellipsoid centre / radii. */
  uSootPos: IUniform<Vector3>;
  uSootRadii: IUniform<Vector3>;
}

export function createSurfaceUniforms(): SurfaceUniforms {
  return {
    uForgePos: { value: new Vector3() },
    uForgeColor: { value: new Color(0, 0, 0) },
    uSootPos: { value: new Vector3(0, -100, 0) },
    uSootRadii: { value: new Vector3(1, 1, 1) },
  };
}

export interface SurfaceOptions {
  /** Height-based ambient occlusion on non-horizontal faces. Default true. */
  ao?: boolean;
  /** 0..1 strength of soot darkening. Default 1. */
  soot?: number;
  /** Multiplier on the forge bounce. Default 1. */
  bounce?: number;
}

const surfaceCommonFrag = /* glsl */ `
uniform vec3 uForgePos;
uniform vec3 uForgeColor;
uniform vec3 uSootPos;
uniform vec3 uSootRadii;
varying vec3 vSurfWorldPos;
varying vec3 vSurfWorldNormal;
`;

export function patchSurfaceMaterial(
  material: MeshStandardMaterial,
  uniforms: SurfaceUniforms,
  options: SurfaceOptions = {},
): void {
  const ao = options.ao ?? true;
  const soot = options.soot ?? 1;
  const bounce = options.bounce ?? 1;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSurfWorldPos;
varying vec3 vSurfWorldNormal;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 swp = vec4(transformed, 1.0);
  vec3 swn = objectNormal;
  #ifdef USE_INSTANCING
    swp = instanceMatrix * swp;
    swn = mat3(instanceMatrix) * swn;
  #endif
  vSurfWorldPos = (modelMatrix * swp).xyz;
  vSurfWorldNormal = normalize(mat3(modelMatrix) * swn);
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${surfaceCommonFrag}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 swn = normalize(vSurfWorldNormal);
  ${ao ? `float hAO = mix(0.55, 1.0, smoothstep(0.0, 0.45, vSurfWorldPos.y));
  diffuseColor.rgb *= mix(1.0, hAO, 1.0 - clamp(swn.y, 0.0, 1.0));` : ''}
  ${soot > 0 ? `vec3 sq = (vSurfWorldPos - uSootPos) / uSootRadii;
  float sootAmt = 1.0 - smoothstep(0.45, 1.05, length(sq));
  sootAmt = max(sootAmt, 0.55 * smoothstep(2.3, 3.6, vSurfWorldPos.y));
  diffuseColor.rgb *= 1.0 - ${soot.toFixed(3)} * 0.9 * sootAmt;` : ''}
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 toF = uForgePos - vSurfWorldPos;
  float d2 = dot(toF, toF);
  vec3 swn = normalize(vSurfWorldNormal);
  float wrap = clamp(dot(swn, toF * inversesqrt(max(d2, 1e-4))) * 0.5 + 0.5, 0.0, 1.0);
  outgoingLight += diffuseColor.rgb * uForgeColor * (${bounce.toFixed(3)} * wrap * wrap / (d2 + 0.5));
}
#include <opaque_fragment>`,
      );
  };
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|ev-surface-${ao ? 1 : 0}-${soot}-${bounce}`;
}

/** Type guard used by the world when walking materials. */
export function isStandard(m: Material): m is MeshStandardMaterial {
  return (m as MeshStandardMaterial).isMeshStandardMaterial === true;
}
