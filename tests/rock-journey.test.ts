/** The real rock played in a Journey, without a browser: a pick with its point drawn out and the ruin's bar bring a block down at the old face. */
import { afterEach, expect, it, vi } from 'vitest';
import type { RockEvent } from '../src/contracts/rock';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { pickHead } from './helpers/madePieces';

vi.setConfig({ testTimeout: 60_000 });
let rig: JourneyRig;
afterEach(() => rig.close());

it('walk in, sound the face, open the cracks with the pick, lever a block out with the bar, and carry stone away', () => {
  rig = openJourney();
  const { items } = rig.journey;
  const heard: RockEvent[] = [];
  rig.rock.subscribe({ event: (event) => void heard.push(event) });
  const item = (name: string) => items.all().find((one) => (one.kind === 'piece' && one.name === name) || (one.kind === 'thing' && one.thing === name))!;
  const hold = (name: string) => {
    const held = items.inHands();
    if (held) items.move(held.id, { at: 'floor', place: 'mine', pose: { x: 16, y: 0, z: 5.4, yaw: 0 } });
    expect(items.move(item(name).id, { at: 'hands' }).ok).toBe(true);
    rig.frame(2);
  };
  items.remove(item('Pick').id, 'lost');
  items.add(pickHead(0.0006, 520), 'gift');
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [19.2, 5.2]] as const) expect(rig.walkTo(x, z), `to ${x}`).toBe(true);
  expect(rig.place().id).toBe('mine');

  rig.lookAt(20.2, 1, 5.2);
  rig.swing(0.1);
  rig.frame(3);
  expect(heard.some((event) => event.type === 'heard')).toBe(true);
  expect(rig.said).toContain(rig.said.find((line) => ['It rings clear: sound rock', 'A dull, heavy knock: ore, or something as heavy', 'It rattles: this piece is loose', 'Hollow behind'].includes(line)));

  const spots: [number, number][] = [];
  for (let y = 0.25; y < 1.5; y += 0.12) for (let z = 4.65; z < 5.8; z += 0.12) spots.push([y, z]);
  for (let i = 0; i < 70; i++) {
    const [y, z] = spots[(i * 37) % spots.length]!;
    rig.lookAt(20.2, y, z);
    rig.swing(0.75);
  }
  hold('pryBar');
  for (let i = 0; i < 40 && !heard.some((event) => event.type === 'freed' && event.massKg > 25); i++) {
    const [y, z] = spots[(i * 37) % spots.length]!;
    rig.lookAt(20.2, y, z);
    rig.right(true);
    rig.seconds(4);
    rig.right(false);
    rig.frame();
  }
  const freed = heard.find((event) => event.type === 'freed' && event.massKg > 25);
  expect(freed, 'a block came out whole').toBeDefined();
  rig.seconds(4);
  expect(heard.some((event) => event.type === 'landed')).toBe(true);
  const kg = () => items.ledger().in.hill ?? 0;
  const heap = rig.journey.fixtures('mine').find((one) => one.id.startsWith('rock:') && rig.rock.near().bodies.some((body) => `rock:${body.id}` === one.id && body.massKg <= 25));
  if (heap) {
    items.move(items.inHands()!.id, { at: 'floor', place: 'mine', pose: { x: 16, y: 0, z: 5.4, yaw: 0 } });
    rig.use(heap.id);
    rig.frame(3);
    expect(kg()).toBeGreaterThan(0);
  }
  expect(rig.walkTo(17, 5.2), 'and nothing walls the player in').toBe(true);
});
