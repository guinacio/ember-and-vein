/**
 * The room's surfaces have the evening painted into them (`render/surface.ts`): sun on the back wall, light through the
 * holes in the roof, the window's cool wash. In a Journey the day moves and the roof is mended, so there these are turned
 * by the clock. Free forge's shaders are not touched: this wraps the materials only when a Journey is built.
 */
import type { MeshStandardMaterial } from 'three';
import type { SmithyMaterials } from '../materials';

export interface PaintedLight {
  /** Low sun through the broken roof onto the wall, 1 as at dusk. */
  uPaintedSun: { value: number };
  /** The pool of sky under the holes in the roof. */
  uPaintedRoof: { value: number };
  /** What comes in at the window and grazes the beams. */
  uPaintedSky: { value: number };
}

/** Words of the surface shader, and the light that each is multiplied by. */
export const PAINTED: readonly (readonly [string, keyof PaintedLight])[] = [
  ['float sunlit = ', 'uPaintedSun'],
  ['vec3(.345,.233,.09) * ', 'uPaintedSun'],
  ['float pool = ', 'uPaintedRoof'],
  ['vec3(.25,.22,.19)*', 'uPaintedSky'],
  ['float upper = ', 'uPaintedSky'],
  ['vec3 ambient = ', 'uPaintedSky'],
];
/** The materials that have any of it. */
export const PAINTED_ON = ['stone', 'hood', 'hearthStone', 'floor', 'timber', 'oak'] as const satisfies readonly (keyof SmithyMaterials)[];

export function turnWithTheDay(mats: SmithyMaterials): PaintedLight {
  const light: PaintedLight = { uPaintedSun: { value: 1 }, uPaintedRoof: { value: 1 }, uPaintedSky: { value: 1 } };
  for (const name of PAINTED_ON) {
    const material: MeshStandardMaterial = mats[name];
    const paint = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      paint.call(material, shader, renderer);
      Object.assign(shader.uniforms, light);
      for (const [words, by] of PAINTED) shader.fragmentShader = shader.fragmentShader.replaceAll(words, `${words}${by} * `);
      shader.fragmentShader = `uniform float uPaintedSun, uPaintedRoof, uPaintedSky;\n${shader.fragmentShader}`;
    };
    material.customProgramCacheKey = () => `${key()}|day`;
  }
  return light;
}
