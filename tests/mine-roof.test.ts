/** The real hill with a room dug too wide in it: the roof warns, comes down, and what it buried can be dug out again. */
import { afterEach, expect, it, vi } from 'vitest';
import type { Where } from '../src/contracts/item';
import type { Vec3 } from '../src/contracts/rock';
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

  for (const [x, z] of [[9.6, 7], [12.6, 7], [15, 5.2], [19.9, 5.2]] as const) expect(rig.walkTo(x, z), `back to ${x}`).toBe(true);
  expect((rig.state().rockNear as { bodies: number }).bodies, 'it lies there in pieces').toBeGreaterThan(3);

  // The hammer is under it, and comes to the hands when it has been dug free.
  const lies = () => items.get(hammer.id)!.where;
  const { x, z } = (lies() as Extract<Where, { at: 'floor' }>).pose;
  expect(Math.hypot(x - rig.player.x, z - rig.player.z), 'near enough to reach').toBeLessThan(2.4);
  rig.press('Digit2');
  expect(lies().at, 'but for the rock on it').toBe('floor');
  expect(rig.said.at(-1)).toContain('You have no hammer with you');
  // As E and the pick do, on what lies between: a heap goes by the armful, here all in one, and what is too heavy to lift is broken first.
  const edge = { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 };
  const eye = [rig.player.x, rig.player.z] as const, farM = Math.hypot(x - eye[0], z - eye[1]);
  const besideM = ([bx, , bz]: Vec3) => {
    const along = Math.min(1, Math.max(0, ((bx - eye[0]) * (x - eye[0]) + (bz - eye[1]) * (z - eye[1])) / farM ** 2));
    return Math.hypot(bx - eye[0] - along * (x - eye[0]), bz - eye[1] - along * (z - eye[1]));
  };
  let work = 0;
  for (; work < 400 && lies().at === 'floor'; work++) {
    const [next] = rig.rock.near().bodies.filter(({ position }) => besideM(position) < 0.7).sort((a, b) => besideM(a.position) - besideM(b.position));
    if (!next) break;
    if (next.kind === 'heap' || next.massKg <= 25) rig.rock.send({ type: 'take', body: next.id, maxKg: next.massKg });
    else for (let blow = 0; blow < 8; blow++) rig.rock.send({ type: 'blow', at: next.position, dir: [0, -1, 0], energyJ: 90, edge });
    rig.frame();
    if (work % 5 === 4) rig.press('Digit2');
  }
  rig.press('Digit2');
  expect(items.inHands()?.id, 'dug out with the pick alone').toBe(hammer.id);
});
