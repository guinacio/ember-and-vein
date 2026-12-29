/**
 * The one repair of the first morning (docs/06 §2): the pick into the fire, a new point, hard again, and back on its
 * handle. Three players in a row never found the handle, and one of them never knew that the point was done.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PieceItem, TimberItem } from '../src/contracts/item';
import { HANDLE_LIES } from '../src/core/journey/handles';
import { endHalfM } from '../src/game/tools/wear';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });

let rig: JourneyRig;
beforeEach(() => {
  rig = openJourney();
}, 30_000);
afterEach(() => rig.close());

const items = () => rig.journey.items;
const pick = () => items().all().find((item): item is PieceItem => item.kind === 'piece' && item.name === 'Pick')!;
const handles = () => items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === 'handle');
const prompt = () => String(rig.hud.setPrompt ?? '');
const times = (text: string) => rig.said.filter((one) => one.includes(text)).length;
/** The pick as if out of the fire, on the anvil. */
const lay = (tempK: number) => {
  const { id, rest } = pick();
  const all = new Float32Array(rest.bar.surfaceK.length).fill(tempK);
  expect(items().change(id, { rest: { ...rest, atH: rig.journey.hoursNow(), bar: { ...rest.bar, surfaceK: all, coreK: all.slice() } } }).ok).toBe(true);
  expect(items().move(id, { at: 'hands' }).ok).toBe(true);
  rig.use('anvil');
  if (rig.state().location === 'held') rig.use('anvil');
  expect(rig.state()).toMatchObject({ location: 'anvil', live: id });
};
/** Off the anvil, in the tongs. */
const lift = () => {
  rig.press('KeyE');
  rig.frame(3);
  expect(rig.journey.live()?.location).toBe('held');
};
const WAITS = 'It wants its handle again, which lies on the chopping block';

it('the handle waits on the chopping block, and the words that say so are there to be read', () => {
  lay(290);
  expect(handles()).toHaveLength(1);
  expect(handles()[0]!.where).toMatchObject({ at: 'floor', place: 'smithy', pose: HANDLE_LIES });
  expect(times('waits on the chopping block, under the window')).toBe(1);
});

it('what is said of the bar is said of the pick', () => {
  lay(290);
  const said: string[] = [];
  for (let i = 0; i < 12; i++) {
    said.push(prompt());
    rig.seconds(25);
  }
  expect(said.join(' ')).toContain('slide the pick');
  expect(said.join(' ')).not.toMatch(/\bbar\b/);
  lift();
  rig.walkTo(1, 0.6);
  Object.assign(rig.player, { yaw: 0, pitch: 0.3 });
  rig.frame(2);
  expect(prompt()).toContain('E — lay the pick down');
});

it('whoever carries the bare head about hears where its handle is, again and again, but not while it is hot', () => {
  lay(700);
  lift();
  rig.walkTo(1, 0.6);
  rig.seconds(10);
  expect(times(WAITS)).toBe(0);
  rig.press('KeyE');
  rig.frame(2);
  const { id, rest } = pick();
  const cold = new Float32Array(rest.bar.surfaceK.length).fill(290);
  items().change(id, { rest: { ...rest, bar: { ...rest.bar, surfaceK: cold, coreK: cold.slice() } } });
  items().move(id, { at: 'hands' });
  rig.seconds(3);
  expect(times(WAITS)).toBe(0);
  rig.seconds(2);
  expect(times(WAITS)).toBe(1);
  rig.seconds(40);
  expect(times(WAITS)).toBe(1);
  rig.seconds(10);
  expect(times(WAITS)).toBe(2);
  // Swung as if it were whole.
  rig.swing(0.1);
  expect(times(WAITS)).toBe(3);
});

it('the head goes on at the block straight out of the tongs, once it is cold', () => {
  lay(290);
  lift();
  rig.standAt('block');
  expect(prompt()).toContain('E — put the pick on its handle');
  rig.press('KeyE');
  rig.frame(2);
  expect(rig.state().work).toBe('handle');
  for (let i = 0; i < 5 && rig.state().work; i++) rig.swing(0.7);
  expect(pick().handle).toMatchObject({ wood: 'ash', kind: 'eye', loose01: 0 });
  expect(handles()).toHaveLength(0);
  expect(items().inHands()?.id).toBe(pick().id);
  // And then where it is for.
  rig.seconds(8);
  expect(times('Out by the stream the ground runs rusty')).toBe(1);
});

it('a hot head is kept off the wood, and says what to do about it', () => {
  lay(900);
  lift();
  rig.standAt('block');
  expect(prompt()).toContain('It would char the wood. Let it cool, or quench it.');
  rig.press('KeyE');
  rig.frame(2);
  expect(rig.state().work).toBeNull();
  expect(pick().handle).toBeUndefined();
  expect(rig.journey.live()?.location).toBe('held');
});

it('says when the point is a point again, once, and what would make it hard', () => {
  lay(1400);
  const live = () => rig.journey.live()!.piece.shape;
  const thin = () => Math.min(endHalfM(live(), 'tip'), endHalfM(live(), 'tang'));
  expect(thin()).toBeGreaterThan(0.004);
  // The mouse draws the aim out to the end, and it stays there while the end grows past it.
  const look = vi.spyOn(rig.host.input, 'look').mockReturnValue({ dx: 40, dy: 0 });
  rig.seconds(1.5);
  look.mockReturnValue({ dx: 0, dy: 0 });
  let blows = 0;
  for (; blows < 60 && thin() > 0.0035; blows++) {
    expect(times('That is a point again')).toBe(0);
    if (blows % 2) rig.press('KeyQ');
    rig.swing(0.75);
    rig.seconds(0.4);
  }
  expect(blows).toBeLessThan(15);
  rig.frame(2);
  expect(times('That is a point again. Hot and into the water, it would be a hard one.')).toBe(1);
  for (let i = 0; i < 3; i++) rig.swing(0.4);
  expect(times('That is a point again')).toBe(1);
});
