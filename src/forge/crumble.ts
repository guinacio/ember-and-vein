/**
 * Burnt steel crumbles under the hammer (M5, the Real damage setting, docs/13 §1.10). Pure: no three, no DOM.
 */
import type { BilletShape } from '../contracts/billet';
import { at, N, R, sectionArea } from './shape';

export const CRUMBLE = {
  /** Only stations burnt past this crumble. */
  minBurn: 0.3,
  /** Area fraction knocked off = min(maxLoss, burn · strain · perStrain). */
  perStrain: 3,
  maxLoss: 0.4,
  /** A section never crumbles below this area (m²): a burnt sliver is left rather than nothing. */
  minAreaM2: 4e-6,
} as const;

/**
 * Shrinks each struck, burnt station's outline about its centre (outlines are kept centred), losing volume.
 * `burn` and `strain` are per station. Returns the area fraction lost per station, or null if nothing crumbled.
 */
export function crumble(shape: BilletShape, burn: ArrayLike<number>, strain: ArrayLike<number>): Float32Array | null {
  let lost: Float32Array | null = null;
  for (let i = 0; i < N; i++) {
    const b = burn[i]!;
    const e = strain[i]!;
    if (!(b > CRUMBLE.minBurn) || !(e > 0) || !Number.isFinite(e)) continue;
    const area = Math.abs(sectionArea(shape.section, i));
    if (!(area > CRUMBLE.minAreaM2)) continue;
    const loss = Math.min(CRUMBLE.maxLoss, b * e * CRUMBLE.perStrain, 1 - CRUMBLE.minAreaM2 / area);
    if (!(loss > 0)) continue;
    const k = Math.sqrt(1 - loss);
    const base = at(i, 0);
    for (let j = 0; j < 2 * R; j++) shape.section[base + j] = shape.section[base + j]! * k;
    (lost ??= new Float32Array(N))[i] = loss;
  }
  return lost;
}
