/**
 * Strike v2 phase C (docs/17 §4.6): how the bar's damage looks. Pure, so node can test it.
 *
 * Two things shape the fissures the billet shader draws from `aDamage`:
 * - `damageVisibility`: a crack below `DAMAGE_SEEN` is invisible (it is incubation that anneals out). From there it
 *   shows at once, at `DAMAGE_FLOOR`, since the game says "a crack shows" at that same crack, and grows to full by
 *   `DAMAGE_FULL`. Applied to the crack only (`drawnDamage`), before the view's `setHeat`: burn is not gated.
 * - the edge factor: a crack starts at the thin edge of the section, so each vertex gets a weight, near 1 at the
 *   narrow edges and lower across the broad faces. The shader multiplies the fissure by it (`aEdge`).
 */

/**
 * Where a crack starts to show. Mirrors `CRACK_SEEN` in `game/breaking.ts` (a test keeps them equal); render does
 * not import the game layer.
 */
export const DAMAGE_SEEN = 0.3;
/** Fissures reach full strength by here. */
export const DAMAGE_FULL = 0.65;
/**
 * How strongly a crack shows the moment it is seen (at `DAMAGE_SEEN`). Without it the ease-in drew a crack the game
 * had just announced at about nothing, and it stayed invisible through the next heats, since a crack that size never
 * anneals and grows only under blows (review of strike v2 C, item 4).
 */
export const DAMAGE_FLOOR = 0.3;

/** The edge factor across the middle of a broad face of a flat bar. */
export const BROAD_FACE_FACTOR = 0.3;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Damage as drawn, 0..1: 0 below `DAMAGE_SEEN`; from it, `DAMAGE_FLOOR`, easing up to 1 at `DAMAGE_FULL` and above.
 */
export function damageVisibility(damage01: number): number {
  return damage01 >= DAMAGE_SEEN ? DAMAGE_FLOOR + (1 - DAMAGE_FLOOR) * smooth(DAMAGE_SEEN, DAMAGE_FULL, damage01) : 0;
}

/**
 * The damage the bar view draws per station, into `out`: the crack through `damageVisibility` (incubation does not
 * show), the burn as it is (a burnt surface shows from the first of it, as it always has). The larger of the two.
 */
export function drawnDamage(crack: Float32Array, burn: Float32Array, out: Float32Array): Float32Array {
  for (let i = 0; i < out.length; i++) out[i] = Math.max(damageVisibility(crack[i] ?? 0), burn[i] ?? 0);
  return out;
}

/**
 * The factor of a vertex, 0..1, from where it sits in its station's outline (a bounding box, y and z in metres).
 * A flat bar's thin edges are the ends of its wide axis: a vertex out there gets 1; one in the middle of a broad face
 * gets `BROAD_FACE_FACTOR`. A square bar has no thin edge, so every vertex gets 1.
 */
export function edgeFactor(y: number, z: number, minY: number, maxY: number, minZ: number, maxZ: number): number {
  const hy = (maxY - minY) / 2;
  const hz = (maxZ - minZ) / 2;
  const wide = Math.max(hy, hz);
  if (!(wide > 1e-7)) return 1;
  const flat = smooth(0.05, 0.5, 1 - Math.min(hy, hz) / wide);
  // How far along the wide axis, 0 at the middle, 1 at the thin edge.
  const along = hy >= hz ? Math.abs(y - (minY + maxY) / 2) / hy : Math.abs(z - (minZ + maxZ) / 2) / hz;
  const edgeness = BROAD_FACE_FACTOR + (1 - BROAD_FACE_FACTOR) * smooth(0.55, 1, along);
  return 1 + flat * (edgeness - 1);
}

/** Reusable scratch for `fillEdgeFactors`: min y, max y, min z, max z per station. */
export function createEdgeScratch(stations: number): Float32Array {
  return new Float32Array(stations * 4);
}

/**
 * Writes the edge factor of every vertex into `out`, from the mesh's positions (x along the bar, y, z across it) and
 * the station of each vertex. Allocation-free: `scratch` is `createEdgeScratch(stations)`.
 */
export function fillEdgeFactors(
  positions: Float32Array,
  vertexStation: Uint16Array,
  scratch: Float32Array,
  out: Float32Array,
): void {
  for (let s = 0; s < scratch.length; s += 4) {
    scratch[s] = Infinity;
    scratch[s + 1] = -Infinity;
    scratch[s + 2] = Infinity;
    scratch[s + 3] = -Infinity;
  }
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const k = vertexStation[i]! * 4;
    const y = positions[i * 3 + 1]!;
    const z = positions[i * 3 + 2]!;
    if (y < scratch[k]!) scratch[k] = y;
    if (y > scratch[k + 1]!) scratch[k + 1] = y;
    if (z < scratch[k + 2]!) scratch[k + 2] = z;
    if (z > scratch[k + 3]!) scratch[k + 3] = z;
  }
  for (let i = 0; i < n; i++) {
    const k = vertexStation[i]! * 4;
    out[i] = edgeFactor(positions[i * 3 + 1]!, positions[i * 3 + 2]!, scratch[k]!, scratch[k + 1]!, scratch[k + 2]!, scratch[k + 3]!);
  }
}
