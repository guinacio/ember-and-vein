/** What the workshop's tests do again and again in a Journey: bring what a build asks for, build it, carry and place. */
import { expect } from 'vitest';
import type { HeapItem, NewItem } from '../../src/contracts/item';
import { buildOf, type Need } from '../../src/game/building/builds';
import { CUTS, SEASONED } from '../../src/game/building/timber';
import { openJourney, type JourneyRig } from './journeyRig';

/** The Journey of the test that runs. Close it after each. */
export let rig: JourneyRig;
export const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));

export const items = () => rig.journey.items;
export const provides = () => rig.journey.provides();
export const workshop = () => rig.state().workshop as { sites: { id: string; build: string; steps: number }[]; fuel: { charcoal: number; cordwood: number }; barrow: { place: string; x: number; z: number } | null; chimneyM: number };
export const balance = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  return { held: items().all().reduce((kg, item) => kg + items().massKg(item), 0), owed: sum(came) - sum(out) };
};
export const floor = (x: number, z: number) => ({ at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } }) as const;
export const quality = { hardnessHV: 120, toughness01: 0.8, fit01: 0.9, c: 0.1, s: 0, p: 0, slag: 2 };
/** Puts what a need asks for on the ground, as another track's work would have. */
export const bring = (need: Need, x: number, z: number, moisture01 = SEASONED): number[] => {
  const where = floor(x, z);
  const things: NewItem[] = 'stuff' in need ? [{ kind: 'heap', stuff: need.stuff, massKg: need.kg, where }]
    : 'part' in need ? [{ kind: 'part', part: need.part, count: need.count, quality, where }]
      : 'thing' in need ? [{ kind: 'thing', thing: need.thing, where }]
        : Array.from({ length: need.count }, () => {
          const { count: _, ...size } = CUTS[need.timber as keyof typeof CUTS];
          return { kind: 'timber' as const, form: need.timber, wood: need.wood ?? 'larch', ...size, moisture01, where };
        });
  return things.map((thing) => {
    const added = items().add(thing, 'gift');
    if (!added.ok) throw new Error(added.why);
    return added.id;
  });
};
/** All heaps of a stuff. */
export const heap = (stuff: string) => items().all().filter((item): item is HeapItem => item.kind === 'heap' && item.stuff === stuff);
export const kgOf = (stuff: string) => heap(stuff).reduce((kg, item) => kg + item.massKg, 0);
/** Strokes until the work lets go of the hands. */
export const workOn = (most = 60) => {
  for (let i = 0; i < most && rig.state().work; i++) {
    rig.left(true);
    rig.frame(8);
    rig.left(false);
    rig.frame(2);
  }
  return rig.state().work;
};
/** Before a build: in the yard beside its ground, never on it. */
const goTo = (id: string, at: { x: number; z: number }) => {
  rig.standAt(`site:${id}`);
  if (at.z < 2.9) return;
  for (const [dx, dz] of [[1.35, 0], [0, 1.35], [0, -1.35], [-1.35, 0]] as const) {
    const [x, z] = [at.x + dx, at.z + dz];
    if (rig.journey.walk('smithy').blocked(x, z, 0, 1.7)) continue;
    Object.assign(rig.player, { x, z });
    // Its near side: what is not begun yet is only ground.
    rig.lookAt(at.x + dx * 0.25, 0.1, at.z + dz * 0.25);
    rig.frame();
    if (rig.state().aimed === `site:${id}`) return;
  }
  throw new Error(`No side of ${id} to work from`);
};
/** Builds something in a fixed place with everything it needs lying by. */
export const raise = (build: string, id = build, moisture01 = SEASONED) => {
  const { stand, steps } = buildOf(build);
  const at = stand.at === 'fixed' ? stand.spots[0]! : { x: 0, z: 0 };
  const [x, z] = at.z < 2.4 ? [at.x < 0 ? -0.2 : 1.4, at.z < 0 ? -0.4 : 1.5] : [at.x + 1.6, at.z + 0.2];
  for (const need of steps.flatMap((step) => step.takes)) bring(need, x, z, moisture01);
  goTo(id, at);
  rig.press('KeyE');
  rig.frame(2);
  expect(workOn(), build).toBeNull();
};
export const nights = (count: number) => {
  for (let i = 0; i < count; i++) rig.use('cot');
};
export const named = (name: string) => items().all().find((item) => (item.kind === 'piece' && item.name === name) || (item.kind === 'thing' && item.thing === name))!;
export const drop = () => {
  for (const item of items().all()) if (item.where.at === 'hands') items().move(item.id, floor(1.4, 1));
};

export const place = (plan: string, x: number, z: number, yaw: number) => {
  for (const need of buildOf(plan).steps.flatMap((step) => step.takes)) bring(need, x, z);
  Object.assign(rig.player, { x, z, yaw, pitch: -0.3 });
  rig.frame();
  choose(plan);
  expect(rig.state().work).toBe('place');
  rig.press('KeyE');
  workOn();
  expect(rig.state().work).toBeNull();
  return workshop().sites.at(-1)!;
};
/** The page the ledger is open at. Null: it is closed. */
export const page = () => rig.state().ledger as { section: string; entry: string | null; text: string } | null;
/** Through the ledger, as a player does: `Tab`, on to the plans, down to this one, `E`. */
export const choose = (plan: string) => {
  rig.press('Tab');
  // It opens where it was left. A part of it that is come to anew opens at its first page.
  do rig.press('KeyD'); while (page()!.section !== 'plans');
  for (let i = 0; i < 40 && page()!.entry !== `plan:${plan}`; i++) rig.press('KeyS');
  rig.press('KeyE');
  rig.frame();
};
export const toYard = () => {
  rig.walkTo(1.4, 1.9);
  rig.walkTo(1.4, 6.8);
};
/** From behind the furnace, where the barrow is built, into the drift. */
export const toMine = () => {
  for (const [x, z] of [[0.6, 9.5], [1.3, 9.5], [1.6, 7], [8.4, 7], [12, 7.1], [13.6, 6.3], [14.3, 5.75], [16.5, 5.2]] as const) expect(rig.walkTo(x, z), `to ${x}, ${z}`).toBe(true);
};
/** Whether the player can go up to an item and take it. */
export const canTake = (id: number): boolean => {
  const was = { ...rig.player };
  try {
    rig.standAt(`item:${id}`);
    return true;
  } catch {
    return false;
  } finally {
    Object.assign(rig.player, was);
    rig.frame();
  }
};
