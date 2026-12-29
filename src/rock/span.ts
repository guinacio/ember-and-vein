/** How wide a gap a bed lies over, and how safely (docs/03 §5.1): it is a beam from wall to wall, or from wall to prop. */
import type { PropSpec, Vec3 } from '../contracts/rock';
import { heated } from './hold';
import type { Block, RockMass } from './mass';
import { areaOf, middleOf } from './solid';
import { add, distance, dot, scale, sub, unit } from './vec';

/** Weight of rock (N/m³). */
export const WEIGHT = 26_000;
/** What soaked rock keeps of its strength in bending. */
const SOAKED = 2 / 3;
/** A bed looks this far for its walls, each way (m). */
const FAR_M = 5;
/** A block belongs to the roof when this much of its underside hangs free. The rest lies on the wall, so walls corbel inward. */
const HANGS = 0.6;
/** A prop holds this much roof round it (m). */
const HOLDS_M = 0.35;
/** A prop driven in more loosely than this carries nothing. */
export const TIGHT = 0.25;

/** The part of a prop that holds a point of the roof: distance in plan from the prop or the cap of the set. */
function reaches(prop: PropSpec, p: Vec3): number {
  const dx = p[0] - prop.at[0], dz = p[2] - prop.at[2];
  if (prop.kind === 'prop') return Math.sqrt(dx * dx + dz * dz);
  // A set stands across the way it faces. Yaw 0 faces -z, as everywhere (`Stance`), so its cap then lies along x.
  const s = Math.sin(prop.yaw), c = Math.cos(prop.yaw);
  const across = Math.max(0, Math.abs(dx * c - dz * s) - prop.widthM / 2), along = dx * s + dz * c;
  return Math.sqrt(across * across + along * along);
}

/** Underside of a block that hangs over open space, or null if it is no roof. */
export function underside(mass: RockMass, block: Block): Vec3 | null {
  const { bare } = mass.touch(block);
  let hangs = 0, all = 0;
  let at: Vec3 = [0, 0, 0];
  block.solid.faces.forEach((face, i) => {
    if (face.n[1] > -0.6) return;
    const area = areaOf(face.loop, face.n);
    all += area;
    hangs += bare[i]!;
    at = add(at, middleOf(face.loop), area);
  });
  if (all === 0 || hangs < HANGS * all) return null;
  at = scale(at, 1 / all);
  return mass.isOpen(add(at, [0, -0.15, 0])) ? at : null;
}

/** The narrowest way across the opening under a point of the roof, from support to support. */
export function spanAt(mass: RockMass, props: Iterable<PropSpec>, at: Vec3, w: Vec3): number {
  const holding = [...props].filter((prop) => prop.tight01 >= TIGHT && distance([prop.at[0], 0, prop.at[2]], [at[0], 0, at[2]]) < FAR_M + 2 && at[1] > prop.at[1] && at[1] < prop.at[1] + prop.heightM + 0.6);
  if (holding.some((prop) => reaches(prop, at) < HOLDS_M)) return HOLDS_M;
  let least = 2 * FAR_M;
  for (let k = 0; k < 8; k++) {
    const flat: Vec3 = [Math.cos((k * Math.PI) / 8), 0, Math.sin((k * Math.PI) / 8)];
    // Along the bed, so that a sloping roof is not taken for a wall.
    const along = unit(sub(flat, scale(w, dot(flat, w))));
    let span = 0;
    for (const side of [1, -1]) {
      let s = 0.1;
      for (; s < FAR_M; s += 0.1) {
        const p = add(at, along, s * side);
        if (!mass.isOpen(add(p, w, -0.15)) || holding.some((prop) => reaches(prop, p) < HOLDS_M)) break;
      }
      // The wall stands somewhere in the last step.
      span += s - 0.05;
      if (span >= least) break;
    }
    least = Math.min(least, span);
  }
  return least;
}

/** How safely a bed lies over a gap (docs/03 §5.1). */
export const safetyOf = (thickM: number, strength: number, spanM: number) => (2 * thickM * strength) / (WEIGHT * spanM * spanM);
export function safetyAt(mass: RockMass, props: Iterable<PropSpec>, block: Block, at: Vec3): number {
  const { layer, wet01, bedM, frame } = block.cell;
  return safetyOf(bedM, layer.roof * (wet01 > 0.3 ? SOAKED : 1) * heated(block.heat01), spanAt(mass, props, at, frame.w));
}
