/**
 * How each bare-metal finish looks (M6, docs/14): the billet shader is built from this table, so the ladder
 * scale → forged → filed → ground → polished reads clearly at the vise's distance in the smithy's dim light.
 *
 * Index 0 is level 1 (forged): the satin of a freshly cut face, M0's look, which cut faces and the end caps keep.
 * Scale (level 0) and forged side faces keep the sim-driven scale look and are not in this table.
 *
 * - albedo: luminance of the base colour.
 * - roughness: lower is glossier.
 * - metalness: bright bare steel under a dim, warm room reads mostly diffuse; only polish is a true mirror.
 * - envBoost: multiplies the room's reflected light (image-based specular) so a polish shows the room.
 */
export interface FinishLook {
  albedo: number;
  roughness: number;
  metalness: number;
  envBoost: number;
}

/**
 * Scale and forged side faces, as the shader draws them from the sim's scale cover (billetView.ts: `scaleCol` and
 * `bareSteel`, their roughness and metalness). Listed here so the whole ladder can be checked in one place.
 */
export const SCALE_LOOK: FinishLook = { albedo: 0.022, roughness: 0.78, metalness: 0.2, envBoost: 1 };
export const FORGED_LOOK: FinishLook = { albedo: 0.092, roughness: 0.6, metalness: 0.86, envBoost: 1 };

/** Levels 1..4: forged (cut satin), filed, ground, polished. */
export const FINISH_LOOK: readonly FinishLook[] = [
  { albedo: 0.36, roughness: 0.42, metalness: 0.64, envBoost: 1 },
  { albedo: 0.34, roughness: 0.55, metalness: 0.25, envBoost: 1 },
  { albedo: 0.48, roughness: 0.3, metalness: 0.5, envBoost: 2 },
  { albedo: 0.85, roughness: 0.06, metalness: 0.95, envBoost: 4.5 },
];

/**
 * A rough estimate of how bright a finish shades (0..1-ish) under `diffuseLight` from the lamps and fire and
 * `envLight` from the room's reflections: the diffuse part of the albedo plus its reflected part, which is
 * stronger the glossier the face. Used to check the ladder brightens at every step.
 */
export function shadedBrightness(look: FinishLook, diffuseLight: number, envLight: number): number {
  const diffuse = look.albedo * (1 - look.metalness) * diffuseLight;
  const specular = (look.metalness * look.albedo + (1 - look.metalness) * 0.04) * envLight * look.envBoost * (1 - 0.5 * look.roughness);
  return diffuse + specular;
}

/** GLSL: `evLadder(f, a1, a2, a3, a4)` interpolates a per-level value at finish level f in [1, 4]. */
export const finishLadderGlsl = /* glsl */ `
float evLadder(float f, float a1, float a2, float a3, float a4) {
  return f < 2. ? mix(a1, a2, f - 1.) : f < 3. ? mix(a2, a3, f - 2.) : mix(a3, a4, f - 3.);
}`;

/** GLSL arguments for one field of the table, levels 1..4, e.g. `0.36, 0.58, 0.7, 0.82`. */
export const ladderArgs = (field: keyof FinishLook) => FINISH_LOOK.map((look) => look[field].toFixed(3)).join(', ');
