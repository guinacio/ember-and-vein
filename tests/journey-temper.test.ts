/**
 * Tempering by eye in a Journey, for every tool and every way to go about it (docs/05 §1): the end is hardened alone, the
 * heat behind it brings up the colours, and water stops them. The morning's own way through it, with the pick, is in
 * `journey-repair.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pattern } from '../src/contracts/billet';
import { BILLET } from '../src/contracts/constants';
import type { PieceItem } from '../src/contracts/item';
import { recordLines } from '../src/game/journey/record';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { drawnTo, STEEL } from './helpers/madePieces';

vi.setConfig({ testTimeout: 60_000 });

let rig: JourneyRig;
afterEach(() => rig.close());

const N = BILLET.stations;
const items = () => rig.journey.items;
const prompt = () => String(rig.hud.setPrompt ?? '');
const times = (text: string | RegExp) => rig.said.filter((one) => (typeof text === 'string' ? one.includes(text) : text.test(one))).length;
const said = (text: string | RegExp, mostS: number) => {
  for (let s = 0; s < mostS * 5 && !times(text); s++) rig.seconds(0.2);
  expect(times(text), rig.said.join(' | ')).toBe(1);
};
const pick = () => items().all().find((item): item is PieceItem => item.kind === 'piece' && item.name === 'Pick')!;
const live = () => items().get(rig.journey.live()!.id) as PieceItem;
const page = () => recordLines(live()).map((line) => line.text);
const press = (code: string) => {
  rig.press(code);
  rig.frame(3);
};

/** In the tongs, as hot as `tempK` at each place along it: 0 in the tongs, 1 its free end. */
const inTongs = (id: number, tempK: (t: number) => number) => {
  if (rig.journey.live()) {
    // Its heat is the item's to give only once it is out of the tongs.
    rig.walkTo(1, 0.6);
    press('KeyE');
    expect(rig.journey.live()).toBeNull();
  }
  const { rest } = items().get(id) as PieceItem;
  const heat = Float32Array.from({ length: N }, (_, i) => tempK((i + 0.5) / N));
  expect(items().change(id, { rest: { ...rest, atH: rig.journey.hoursNow(), bar: { ...rest.bar, surfaceK: heat, coreK: heat.slice() } } }).ok).toBe(true);
  if (items().inHands()?.id !== id) expect(items().move(id, { at: 'hands' }).ok).toBe(true);
  rig.use('anvil');
  if (rig.state().location === 'held') rig.use('anvil');
  expect(rig.state()).toMatchObject({ location: 'anvil', live: id });
  press('KeyE');
  expect(rig.journey.live()?.location).toBe('held');
};
/** A bar on its guide's outline that never left the tongs: it has no name yet. */
const bar = (pattern: Pattern, lengthM: number, c = 0.6): number => {
  const { id: _, ...made } = drawnTo(pattern, lengthM);
  const put = items().add({ ...made, name: 'Bar', piece: { ...made.piece, composition: { ...STEEL, c } }, where: { at: 'hands' } }, 'gift');
  if (!put.ok) throw new Error(put.why);
  return put.id;
};
/** Its tip alone into the bath, `underM` deep. */
const dip = (bath: 'tub' | 'oil' = 'tub', underM = 0.03) => {
  rig.standAt(bath);
  press('KeyQ');
  for (let cm = 3; cm > Math.round(underM * 100); cm--) rig.mouse(0, 0, 1);
  press('KeyE');
  expect(rig.journey.live()?.location).toBe(bath);
};
const HARD = 'Hard: a file skates off it. Take it out while the rest still glows.';

describe('the colour a tool is stopped at', () => {
  it.each([['Drill', 'golden straw', 0.3], ['Chisel', 'purple', 0.2]] as const)(
    'a %s fresh from the anvil has no name yet, and is called at %s all the same', (pattern, colour, lengthM) => {
      rig = openJourney();
      inTongs(bar(pattern, lengthM), () => 1180);
      dip();
      said(HARD, 15);
      press('KeyE');
      expect(live().name).toBe('Bar');
      expect(rig.said.at(-1)).toContain(`when ${colour} comes, back into the water`);
      said(new RegExp(`^${colour}\\. Into the water with it\\.$`, 'i'), 60);
      press('KeyE');
      expect(rig.said.at(-1)).toContain(`Stopped at ${colour}: hard, and no longer brittle.`);
    });

  it('is named and called in the close view too', () => {
    rig = openJourney();
    inTongs(pick().id, () => 1150);
    dip();
    said(HARD, 10);
    press('KeyE');
    press('KeyI');
    expect(prompt()).toBe('Mouse — rotate   ·   its end: no colour yet   ·   I or E — return');
    said('Bronze. Into the water with it.', 40);
    expect(prompt()).toContain('its end: bronze');
  });

  it('called late, it is called by what it is by then', () => {
    rig = openJourney();
    rig.lightHearth();
    inTongs(pick().id, () => 1150);
    dip();
    said(HARD, 10);
    press('KeyE');
    // Back into the coals, where nobody sees its end.
    rig.use('hearth');
    for (let s = 0; s < 40 && !((live().record.temperFilm01 ?? 0) > 0.46); s++) rig.seconds(0.5);
    press('KeyE');
    expect(times(/^(Purple|Blue|Grey-blue) already, past bronze\. Into the water with it\.$/), rig.said.join(' | ')).toBe(1);
    expect(times('Bronze. Into the water')).toBe(0);
  });
});

describe('what the record says of it', () => {
  it.each([0.01, 0.02, 0.03])('one quench and its temper, with %s m under the water', (underM) => {
    rig = openJourney();
    inTongs(pick().id, () => 1180);
    dip('tub', underM);
    said(HARD, 15);
    press('KeyE');
    said('Bronze. Into the water with it.', 90);
    press('KeyE');
    expect(rig.said.at(-1)).toContain('Stopped at bronze');
    rig.seconds(3);
    expect(live().record.quenches).toEqual(['water']);
    expect(page()).toContain('Water, tempered to bronze.');
  });

  it('a quench is in it, however soon after it the game was left', async () => {
    rig = openJourney();
    inTongs(pick().id, () => 1200);
    rig.use('tub');
    said('Hard: a file skates off it.', 15);
    const saved = await rig.leaveAndSave();
    rig.close();
    rig = openJourney({ saved });
    rig.seconds(30);
    expect(pick().record.quenches).toEqual(['water']);
  });
});

describe('what the water is said to do', () => {
  /** Hard all through, and cold. */
  const hardened = (pattern: Pattern, lengthM: number) => {
    const id = bar(pattern, lengthM);
    inTongs(id, () => 1130);
    rig.use('tub');
    said('Hard: a file skates off it.', 20);
    rig.seconds(15);
    press('KeyE');
    return id;
  };
  it('a spring drawn to blue goes in to stop it, and is not sent back to the fire', () => {
    rig = openJourney();
    const id = hardened('Flat spring', 0.4);
    inTongs(id, () => 660);
    rig.standAt('tub');
    expect(prompt()).toContain('°C');
    expect(prompt()).not.toContain('too cool to turn hard');
    // Heated to be hardened again, and not hot enough.
    press('KeyE');
    rig.seconds(10);
    press('KeyE');
    inTongs(id, () => 960);
    rig.seconds(2);
    rig.standAt('tub');
    expect(prompt()).toContain('too cool to turn hard: back to the fire first');
    press('KeyE');
    said('It wanted more heat, up to a full orange.', 20);
  });

  it('with only its end hot, the last word is still what a file tells, and then the rest goes in', () => {
    rig = openJourney();
    inTongs(pick().id, (t) => (t > 0.95 ? 1180 : 760));
    dip();
    said(/^Hard: a file skates off it\./, 15);
    expect(rig.said.at(-1)).toBe('Hard: a file skates off it. The rest goes in to cool. It is brittle like this, until it is tempered.');
    rig.seconds(12);
    expect(rig.journey.live()!.hottestK).toBeLessThan(420);
  });

  it('in the oil pot nothing goes in by itself, and nothing is promised', () => {
    rig = openJourney();
    (rig.journey.provides().stations as Set<string>).add('oil');
    inTongs(bar('Gad', 0.25, 0.7), () => 1180);
    dip('oil');
    // Oil is slow, and holds the thick end back far longer than the point.
    rig.seconds(60);
    press('KeyE');
    expect(rig.said.at(-1)).toContain('when bronze comes');
    said('Bronze. Into the water with it.', 90);
    rig.standAt('oil');
    press('KeyE');
    expect(rig.said.at(-1)).toBe('Stopped at bronze: hard, and no longer brittle. Leave it there until the glow behind it is out.');
  });

  it.each([0.3, 0.35])('at %s percent of carbon the end that was drawn is not called soft, nor sent back to the fire', (c) => {
    rig = openJourney();
    items().change(pick().id, { piece: { ...pick().piece, composition: { ...STEEL, c } } });
    inTongs(pick().id, () => 1200);
    dip();
    said(/a file/, 15);
    press('KeyE');
    expect(rig.said.at(-1)).toContain('when bronze comes, back into the water');
    said('Bronze. Into the water with it.', 60);
    press('KeyE');
    rig.seconds(5);
    expect(times('wanted more heat')).toBe(0);
    expect(rig.said.at(-1)).toMatch(/^Stopped at bronze: (tough, though a file still bites it|hard, and no longer brittle)\./);
  });
});
