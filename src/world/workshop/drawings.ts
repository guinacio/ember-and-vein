/**
 * The old smith's drawings, pinned to a board by the door. They stand in for the Journey's ledger until that opens the
 * plans: then this file and `core/building/drawings.ts` go, and whoever still names them is what else has to.
 */
import { Vector3 } from 'three';
import { timber } from '../architecture';
import { bevelBox, trs } from '../kit';
import type { PartBatch } from './parts';

/** Middle of the board on the front wall, and the stretch of that wall it takes. */
export const DRAWINGS = { x: 0.52, y: 1.5, z: 2.37, wall: { minX: 0.3, maxX: 0.8, minZ: 2.2, maxZ: 2.5, minY: 1.2, maxY: 1.9 } } as const;

export function drawDrawings(batch: PartBatch, wood: number): void {
  const { x, y, z } = DRAWINGS;
  timber(batch, 'timber', new Vector3(x - 0.23, y, z), new Vector3(x + 0.23, y, z), 0.02, 0.56, { tint: wood });
  for (const [dx, dy, tilt] of [[-0.1, 0.1, 0.05], [0.1, 0.08, -0.07], [-0.02, -0.12, -0.03]] as const) {
    batch.add('floor', bevelBox(0.16, 0.2, 0.003, 0), trs(x + dx, y + dy, z - 0.016, 0, 0, tilt), { tint: 0xd9cba8, vary: 0.08 });
  }
}
