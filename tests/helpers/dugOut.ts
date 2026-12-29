/** The save of a player who stands in the real hill with some of it dug out already. */
import type { JourneySave } from '../../src/contracts/journey';
import type { Vec3 } from '../../src/contracts/rock';
import { THE_HILL } from '../../src/rock/hill';
import { createMass, saveBlock } from '../../src/rock/mass';
import { openJourney } from './journeyRig';

let fresh: JourneySave | null = null;
async function newJourney(): Promise<JourneySave> {
  const rig = openJourney();
  const saved = await rig.leaveAndSave();
  rig.close();
  return saved;
}

/** The player stands at `at` and looks into the hill; every block whose middle lies in one of the boxes is gone. */
export async function dugOut(at: Vec3, ...boxes: [Vec3, Vec3][]): Promise<JourneySave> {
  const saved = structuredClone(fresh ??= await newJourney());
  const mass = createMass(THE_HILL);
  for (const [min, max] of boxes) for (const block of mass.near(min, max)) {
    if (block.solid.centre.every((v, i) => v > min[i]! && v < max[i]!)) mass.replace(block, []);
  }
  const { data } = saved.parts.rock as { data: Record<string, unknown> };
  // The rock looks over what was opened as soon as it wakes.
  Object.assign(data, { blocks: [...mass.touched()].map(([key, blocks]) => [key, blocks.map(saveBlock)]), opened: boxes.map(([a, b]) => a.map((v, i) => (v + b[i]!) / 2)) });
  return { ...saved, place: 'mine', stance: { x: at[0], y: at[1], z: at[2], yaw: -Math.PI / 2, pitch: 0 } };
}

/** A room off the end of the adit too wide to stand, and where the player is under the worst of it. It gives way in about 21 s, and more of it in the night after. */
export const TOO_WIDE: [Vec3, Vec3] = [[20, 0, 3.4], [22.6, 1.9, 7]];
export const UNDER_IT: Vec3 = [21.6, 0, 5.2];
