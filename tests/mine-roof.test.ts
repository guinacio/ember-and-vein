/** The real hill with a room dug too wide in it: the roof warns, comes down, and what it buried can be dug out again. */
import { afterEach, expect, it, vi } from 'vitest';
import type { JourneySave } from '../src/contracts/journey';
import type { Vec3 } from '../src/contracts/rock';
import { THE_HILL } from '../src/rock/hill';
import { createMass, saveBlock } from '../src/rock/mass';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 90_000 });
let rig: JourneyRig;
afterEach(() => rig.close());

/** The save of a player who stands at `at` in a hill with these boxes emptied, block by block. */
async function dugOut(at: Vec3, ...boxes: [Vec3, Vec3][]): Promise<JourneySave> {
  rig = openJourney();
  const saved = await rig.leaveAndSave();
  rig.close();
  const mass = createMass(THE_HILL);
  for (const [min, max] of boxes) for (const block of mass.near(min, max)) {
    if (block.solid.centre.every((v, i) => v > min[i]! && v < max[i]!)) mass.replace(block, []);
  }
  const { data } = saved.parts.rock as { data: Record<string, unknown> };
  // The rock looks over what was opened as soon as it wakes.
  Object.assign(data, { blocks: [...mass.touched()].map(([key, blocks]) => [key, blocks.map(saveBlock)]), opened: boxes.map(([a, b]) => a.map((v, i) => (v + b[i]!) / 2)) });
  return { ...saved, place: 'mine', stance: { x: at[0], y: at[1], z: at[2], yaw: -Math.PI / 2, pitch: 0 } };
}

it('warns by sight, sound and words for twenty seconds, falls, and leaves the way open to who comes back with a pick', async () => {
  const saved = await dugOut([22, 0, 5.2], [[20, 0, 2.6], [24.4, 1.9, 8]]);
  rig = openJourney({ saved });
  const { items } = rig.journey;
  const pick = items.all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
  items.move(pick.id, { at: 'hands' });
  const sledge = items.all().find((item) => item.kind === 'thing' && item.thing === 'sledge')!;
  items.move(sledge.id, { at: 'floor', place: 'mine', pose: { x: 21.8, y: 0, z: 5.2, yaw: 0 } });
  const first: Record<string, number> = {};
  let s = 0;
  for (; s < 120 && !rig.state().black; s += 0.05) {
    rig.frame();
    for (const event of rig.state().happened as string[]) first[event] ??= s;
    if (rig.rock.near().dust.length > 0) first.grit ??= s;
  }
  expect(rig.state().black, 'it hit the player').toBe(true);
  expect(first.roofFell! - first.grit!, 'from the first grit').toBeGreaterThan(20);
  expect(first.roofWarned! - first.grit!, 'said soon after').toBeLessThan(4);
  expect(rig.said.join(' ')).toMatch(/Grit trickles|roof is cracking/);
  rig.seconds(6);
  expect(rig.state().place).toBe('smithy');
  expect(items.inHands()?.id).toBe(pick.id);
  expect(rig.said.join(' ')).toContain('under the rock');
  for (const [x, z] of [[9.6, 7], [12.6, 7], [15, 5.2], [19, 5.2]] as const) expect(rig.walkTo(x, z), `back to ${x}`).toBe(true);
  expect((rig.state().rockNear as { bodies: number }).bodies, 'it lies there in pieces').toBeGreaterThan(3);
});
