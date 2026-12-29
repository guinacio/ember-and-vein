/** The real hill with a room dug too wide in it: the roof warns, comes down, and what it buried can be dug out again. */
import { afterEach, expect, it, vi } from 'vitest';
import { TOO_WIDE, UNDER_IT, dugOut } from './helpers/dugOut';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });
let rig: JourneyRig;
afterEach(() => rig.close());

it('warns by sight, sound and words for twenty seconds, falls, and leaves the way open to who comes back with a pick', async () => {
  rig = openJourney({ saved: await dugOut(UNDER_IT, TOO_WIDE) });
  const { items } = rig.journey;
  const pick = items.all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
  items.move(pick.id, { at: 'hands' });
  const hammer = items.add({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 0 } }, 'gift');
  if (!hammer.ok) throw new Error(hammer.why);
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

  rig.seconds(9);
  expect(rig.state()).toMatchObject({ place: 'smithy', black: false });
  expect(rig.journey.hoursNow(), 'one night, not two').toBeCloseTo(30, 1);
  expect(rig.said.filter((line) => line.startsWith('Morning'))).toHaveLength(1);
  expect(items.inHands()?.id).toBe(pick.id);
  expect(rig.said.join(' ')).toContain('under the rock');

  for (const [x, z] of [[9.6, 7], [12.6, 7], [15, 5.2], [19, 5.2]] as const) expect(rig.walkTo(x, z), `back to ${x}`).toBe(true);
  expect((rig.state().rockNear as { bodies: number }).bodies, 'it lies there in pieces').toBeGreaterThan(3);
});
