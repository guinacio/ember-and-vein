/**
 * The one repair of the first morning (docs/06 §2): the pick into the fire, a new point, hard again, and back on its
 * handle. Three players in a row never found the handle, and one of them never knew that the point was done.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import type { PieceItem, TimberItem } from '../src/contracts/item';
import { FINISH } from '../src/contracts/workpiece';
import { HANDLE_LIES } from '../src/core/journey/handles';
import { reading } from '../src/core/journey/pieces';
import { recordLines } from '../src/game/journey/record';
import { edgeAt } from '../src/game/tools/edge';
import { endHalfM } from '../src/game/tools/wear';
import { compareStation, HANDLE_TO } from '../src/forge/patterns';
import { markOf } from '../src/game/guidance';
import { HEARTH } from '../src/world/layout';
import { followAdvice } from './helpers/adviceSmith';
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
/** Struck in an earlier heat: it has been seen to. */
const struck = () => void items().change(pick().id, { record: { ...pick().record, blows: 6 } });
/** Slow strokes at the bellows until the fire has done its work. */
const pump = (until: () => boolean, mostS = 90) => {
  for (let s = 0; s < mostS && !until(); s++) {
    rig.left(true);
    rig.frame(2);
    rig.left(false);
    rig.seconds(0.9);
  }
  expect(until()).toBe(true);
};
const WAITS = 'It wants its handle again, which lies on the chopping block';

it('the handle waits on the chopping block, and the words that say so are there to be read', () => {
  lay(290);
  expect(handles()).toHaveLength(1);
  expect(handles()[0]!.where).toMatchObject({ at: 'floor', place: 'smithy', pose: HANDLE_LIES });
  expect(times('waits on the chopping block, under the window')).toBe(1);
  // One line at a time: what the end wants comes once that has been read.
  rig.seconds(3);
  expect(rig.said.at(-1)).toContain('waits on the chopping block, under the window');
  rig.seconds(3);
  expect(rig.said.at(-1)).toMatch(/^Its end is 1[1-3] mm thick\./);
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
  struck();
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
  struck();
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
  expect(prompt()).toContain('It would char the wood   ·   Shift + E at the tub cools all of it');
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
  expect(times('That is a point again. Heat it once more, and put only its tip in the water: then it is a hard one.')).toBe(1);
  // Turned between the blows, the end comes back over that thickness and goes under it again.
  const turned = (most: number, until = () => false) => {
    for (let i = 0; i < most && !until(); i++) {
      rig.press('KeyQ');
      rig.swing(0.75);
      rig.seconds(0.4);
    }
  };
  turned(8);
  expect(times('That is a point again')).toBe(1);
  // Off the anvil a little over it, and back on: it is still a point.
  lift();
  rig.walkTo(1, 0.6);
  rig.press('KeyE');
  rig.frame(2);
  const { piece } = pick(), section = piece.shape.section.slice();
  for (let k = section.length - 4 * 2 * BILLET.radial; k < section.length; k++) section[k]! *= 0.0042 / endHalfM(piece.shape, 'tip');
  // Nothing gains mass by itself, so it is a little shorter.
  const ds = piece.shape.ds.map((m) => m * 0.98);
  expect(items().change(pick().id, { piece: { ...piece, shape: { ...piece.shape, section, ds } } }, 'forge').ok).toBe(true);
  expect(items().move(pick().id, { at: 'hands' }).ok).toBe(true);
  rig.use('anvil');
  if (rig.state().location === 'held') rig.use('anvil');
  expect(thin()).toBeCloseTo(0.0042, 4);
  rig.seconds(6);
  turned(4);
  expect(times('mm thick')).toBe(1);
  expect(times('That is a point again')).toBe(1);
});

it('the pick is on its outline but for its end, and whoever does what the line says has a point in one heat', () => {
  const old = pick().piece;
  expect(old.guide).toBe('Pick');
  const marks = Array.from(old.shape.ds, (_, i) => markOf(compareStation(old.shape, 'Pick', i)));
  expect(marks.slice(HANDLE_TO + 1, 40)).toEqual(marks.slice(HANDLE_TO + 1, 40).fill('done'));
  expect(marks.slice(-4)).toEqual(Array(4).fill('thickWide'));
  for (const seed of [1, 7, 42]) {
    const sitting = followAdvice('Pick', { piece: old, journey: true, aimErrorM: 0.006, seed, until: (shape) => endHalfM(shape, 'tip') <= 0.0035 });
    expect(sitting.heats, `seed ${seed}`).toBe(1);
    expect(sitting.blows, `seed ${seed}`).toBeLessThanOrEqual(12);
    // The fit is near enough long before the end is: nothing is said of what comes after until there is a point.
    expect(sitting.lines.join('\n'), `seed ${seed}`).not.toMatch(/harden/);
  }
  const done = followAdvice('Pick', { piece: old, journey: true, maxMinutes: 4 });
  expect(done.lines.at(-1)).toMatch(/Now harden the last 3 cm/);
});

it('the tongs go after the hammer, so the point struck out as the line says is a straight one', () => {
  const old = pick().piece;
  // With the tongs still, the eye held the point over the face, and each blow bent it down before it forged it: 20 mm and more.
  for (const [aimErrorM, seed] of [[0, 1], [0.006, 1], [0.006, 42], [0.012, 1], [0.012, 99]] as const) {
    const sitting = followAdvice('Pick', { piece: old, journey: true, aimErrorM, seed, until: (shape) => endHalfM(shape, 'tip') <= 0.0035 });
    const { offset } = sitting.store.piece().shape;
    for (const axis of [0, 1]) {
      const line = Array.from({ length: BILLET.stations - HANDLE_TO }, (_, k) => offset[2 * (HANDLE_TO + k) + axis]!);
      expect(Math.max(...line) - Math.min(...line), `${aimErrorM} m, seed ${seed}`).toBeLessThan(0.008);
    }
    // The hand that holds it down never tells the smith to lower it.
    expect(sitting.lines.join('\n')).not.toMatch(/holds? the bar|X levels/);
  }
});

it('a pick is brought down on the face wherever the hammer is, until the smith tilts it themselves', () => {
  lay(1400);
  const tilt = () => (rig.state() as unknown as { bar: { tiltRad: number } }).bar.tiltRad;
  const aim = (dx: number) => {
    for (let i = 0; i < 30; i++) rig.mouse(dx);
    rig.seconds(0.4);
  };
  aim(-30);
  expect(tilt()).toBe(0);
  aim(30);
  expect(tilt()).toBeGreaterThan(0.02);
  rig.right(true);
  rig.mouse(0, 25);
  rig.right(false);
  const own = tilt();
  expect(own).toBeLessThan(0.02);
  aim(-30);
  aim(30);
  expect(tilt()).toBe(own);
  rig.press('KeyX');
  rig.seconds(0.6);
  expect(tilt()).toBeGreaterThan(0.02);
});

it('taken off the anvil without a point, it says how much is still to do', () => {
  lay(1400);
  // What it is to come to is said before the first blow, and not again while nothing has changed.
  rig.seconds(6);
  expect(rig.said.at(-1)).toMatch(/^Its end is 1[1-3] mm thick\. Drawn out to 7, it is a point again\.$/);
  lift();
  expect(times('Not a point yet')).toBe(0);
  rig.use('anvil');
  rig.swing(0.75);
  rig.seconds(0.4);
  lift();
  expect(rig.said.at(-1)).toMatch(/^Not a point yet: its end is (9|1\d) mm thick\. At 7 it bites\.$/);
  rig.use('anvil');
  rig.frame(2);
  expect(times('Drawn out to 7')).toBe(1);
});

it('whoever looks at the stones of the hearth with the pick in the tongs means its fire', () => {
  rig.lightHearth();
  lay(900);
  lift();
  rig.standAt('hearth');
  for (const y of [0.3, 0.5, 0.7]) {
    rig.lookAt(rig.player.x, y, HEARTH.maxZ);
    expect(prompt(), `${y} m up`).toContain('E — bury the pick in the coals');
  }
});

it('at the water it says before the quench that it would be for nothing', () => {
  lay(1010);
  lift();
  rig.standAt('tub');
  expect(prompt()).toContain('°C, too cool to turn hard: back to the fire first');
  rig.press('KeyE');
  rig.frame(2);
  expect(rig.state().location).toBe('tub');
  for (let s = 0; s < 40 && !times('a file'); s++) rig.seconds(1);
  expect(times('Leave it in')).toBeLessThanOrEqual(1);
  expect(times('had cooled below critical heat')).toBe(0);
});

it('from the fire to the handle: nobody waits, and nobody is sent back', () => {
  rig.clearHearth();
  items().move(pick().id, { at: 'hands' });
  rig.use('hearth');
  // The fire is lit with the pick in the hand, and it stays there.
  expect(rig.said.at(-1)).toContain('The kindling catches.');
  expect(items().inHands()?.id).toBe(pick().id);
  expect(pick().handle).toBeDefined();
  rig.standAt('hearth');
  expect(prompt()).toContain('E — bury the pick in the coals');
  rig.press('KeyE');
  rig.frame(3);
  const tipK = () => rig.journey.live()!.hottestK;
  pump(() => tipK() > 1240);
  rig.press('KeyE');
  rig.frame(2);
  rig.use('anvil');
  expect(rig.state().location).toBe('anvil');
  for (let i = 0; i < 5; i++) {
    rig.swing(0.75);
    rig.seconds(0.4);
  }
  lift();
  rig.use('hearth');
  pump(() => tipK() > 1240);
  rig.press('KeyE');
  rig.frame(2);
  rig.use('tub');
  expect(rig.state().location).toBe('tub');
  for (let s = 0; s < 30 && !times('Hard: a file skates off it.'); s++) rig.seconds(1);
  expect(rig.said.at(-1)).toBe('Hard: a file skates off it. The rest goes in to cool. It is brittle like this, until it is tempered.');
  // As long as it takes to read that and lift it out.
  rig.seconds(3);
  rig.press('KeyE');
  rig.frame(3);
  expect(rig.journey.live()?.location).toBe('held');
  rig.standAt('block');
  expect(prompt()).toContain('E — put the pick on its handle');
  // One quench, whatever went in after the point.
  rig.press('KeyE');
  rig.frame(3);
  expect(pick().record.quenches).toEqual(['water']);
  for (let i = 0; i < 5 && rig.state().work; i++) rig.swing(0.7);
  expect(pick().handle).toMatchObject({ kind: 'eye' });
  rig.seconds(8);
  expect(times('Out by the stream the ground runs rusty')).toBe(1);
});

describe('the tip alone hardened, and drawn by the heat behind it', () => {
  const said = (text: string, mostS: number) => {
    for (let s = 0; s < mostS * 5 && !times(text); s++) rig.seconds(0.2);
    expect(times(text), rig.said.join(' | ')).toBe(1);
  };
  const out = () => {
    rig.press('KeyE');
    rig.frame(3);
    expect(rig.journey.live()?.location).toBe('held');
  };
  /** Glowing, with only its tip under water, until a file skates off that. */
  const hardTip = () => {
    lay(1150);
    lift();
    rig.standAt('tub');
    rig.press('KeyQ');
    rig.press('KeyE');
    said('Hard: a file skates off it. Take it out while the rest still glows.', 10);
  };
  const edge = () => {
    const item = pick();
    return edgeAt(reading(item, rig.journey.hoursNow()), 'tip', items().massKg(item));
  };

  it('the colour shows on it and is called, water stops it there, and the pick no longer chips', () => {
    hardTip();
    out();
    expect(rig.said.at(-1)).toContain('when bronze comes, back into the water');
    // Nothing shows through scale: the end is rubbed bright, and only the end.
    const { finish } = rig.journey.live()!.piece.surface, of = (i: number) => finish[i * BILLET.radial]!;
    expect(of(BILLET.stations - 1)).toBeGreaterThan(FINISH.forged);
    expect(of(BILLET.stations >> 1)).toBeLessThanOrEqual(FINISH.forged);
    const shown: string[] = [];
    for (let s = 0; s < 40 && !times('Bronze.'); s++) {
      rig.seconds(1);
      shown.push(/its end: ([a-z ,]*[a-z])/.exec(prompt())?.[1] ?? '');
      expect(prompt()).not.toContain('too cool to turn hard');
    }
    expect([...new Set(shown)].join(' > ')).toMatch(/no colour yet > pale straw.* > golden straw.* > bronze/);
    // Long enough to be watched, and not to be waited for.
    expect(shown.length).toBeGreaterThan(5);
    expect(shown.length).toBeLessThan(30);
    rig.press('KeyE');
    rig.frame(3);
    expect(rig.said.at(-1)).toBe('Stopped at bronze: hard, and no longer brittle. Leave it there and look about you: once the glow behind it is out, the rest goes in by itself.');
    said('The glow behind it is out, and all of it goes in to cool.', 120);
    rig.seconds(12);
    out();
    expect(pick().record.quenches).toEqual(['water']);
    expect(recordLines(pick()).map((line) => line.text)).toContain('Water, tempered to bronze.');
    rig.use('block');
    const { hardnessHV, toughness01 } = edge();
    expect(hardnessHV).toBeGreaterThan(560);
    // `rock/edge.ts`: below this hardness, and above this toughness, no blow takes a flake off it.
    expect(hardnessHV).toBeLessThan(640);
    expect(toughness01).toBeGreaterThan(0.35);
  });

  it('back in the water too soon it is as brittle as before, and too late it is soft: both are said', () => {
    hardTip();
    out();
    rig.seconds(1);
    rig.press('KeyE');
    rig.frame(3);
    expect(rig.said.at(-1)).toContain('Stopped before any colour came: its end is as brittle as it was.');
    out();
    expect(rig.said.at(-1)).toContain('bronze');
    rig.seconds(45);
    rig.press('KeyE');
    rig.frame(3);
    expect(rig.said.at(-1)).toMatch(/^Stopped at (blue|grey-blue): tough, but it will blunt sooner\./);
  });

  it('left in the water, the rest follows it once it has lost its glow', () => {
    hardTip();
    said('The glow behind it is out, and all of it goes in to cool.', 150);
    rig.seconds(12);
    expect(rig.journey.live()!.hottestK).toBeLessThan(420);
    expect(recordLines(pick()).map((line) => line.text)).toContain('Water, not tempered.');
  });
});

it('a pick nobody has struck is sent neither to its handle nor to the ore', () => {
  lay(290);
  lift();
  rig.walkTo(1, 0.6);
  rig.seconds(10);
  expect(times(WAITS)).toBe(0);
  rig.standAt('block');
  rig.press('KeyE');
  for (let i = 0; i < 5 && rig.state().work; i++) rig.swing(0.7);
  expect(pick().handle).toBeDefined();
  rig.seconds(8);
  expect(times('Out by the stream')).toBe(0);
});

it('a pick that went into the water too cold is said to be soft', () => {
  lay(870);
  lift();
  rig.use('tub');
  rig.seconds(12);
  expect(times('As soft as it went in: a file bites easily. It wanted more heat, up to a full orange.')).toBe(1);
  expect(rig.said.filter((one) => /file/.test(one))).toHaveLength(1);
  expect(rig.journey.live()!.hottestK).toBeLessThan(470);
});

it('a hard pick that is only cooled again is told nothing', () => {
  lay(1150);
  lift();
  rig.use('tub');
  rig.seconds(12);
  expect(times('Hard: a file skates off it.')).toBe(1);
  rig.press('KeyE');
  rig.frame(3);
  const said = rig.said.length;
  rig.use('tub');
  rig.seconds(12);
  expect(rig.said.slice(said).filter((one) => /file|hard|soft/i.test(one))).toEqual([]);
});

it('its handle is still its handle when it lies somewhere else, and goes back on the block', () => {
  lay(290);
  struck();
  lift();
  const [handle] = handles();
  items().move(handle!.id, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 6, yaw: 0 } });
  rig.walkTo(1, 0.6);
  rig.seconds(5);
  expect(rig.said.at(-1)).toBe('It wants its handle again, which lies in the yard. They go together at the chopping block, under the smithy\'s window.');
  rig.standAt('block');
  expect(prompt()).toContain('It wants its handle   ·   it lies in the yard');
  rig.walkTo(1, 0.6);
  Object.assign(rig.player, { yaw: 0, pitch: 0.3 });
  rig.frame(2);
  rig.press('KeyE');
  rig.frame(2);
  items().move(handle!.id, { at: 'hands' });
  rig.standAt('block');
  expect(prompt()).toContain('E — lay the handle on the block');
  rig.press('KeyE');
  rig.frame(2);
  expect(handles()[0]!.where).toMatchObject({ pose: HANDLE_LIES });
});

it('the name of the pick in the fire is not given to the bars on the rack', () => {
  rig.clearHearth();
  rig.use('hearth');
  items().move(pick().id, { at: 'hands' });
  rig.use('hearth');
  expect(rig.journey.live()).toMatchObject({ id: pick().id, location: 'hearth' });
  const bar = items().all().find((item) => item.kind === 'piece' && item.where.at === 'holder' && (item.name ?? 'Bar') === 'Bar')!;
  rig.standAt(`item:${bar.id}`);
  expect(prompt()).toMatch(/E — pick up the (?!pick)/);
  rig.press('KeyE');
  rig.frame(2);
  // Close before the rack there may be no room to set it down.
  rig.walkTo(1, 0.6);
  Object.assign(rig.player, { pitch: 0.5 });
  rig.frame(2);
  expect(prompt()).toMatch(/E — set down the (?!pick)/);
});

it('a fire nobody blows into is said to want air, once the bellows are known', () => {
  rig.clearHearth();
  rig.use('hearth');
  items().move(pick().id, { at: 'hands' });
  rig.use('hearth');
  rig.standAt('hearth');
  expect(prompt()).toContain('pump the bellows');
  expect(prompt()).not.toContain('wants air');
  for (let i = 0; i < 3; i++) {
    rig.left(true);
    rig.frame(2);
    rig.left(false);
    rig.seconds(1);
  }
  expect(prompt()).not.toContain('wants air');
  rig.seconds(4);
  expect(prompt()).toContain('The fire wants air: left mouse, in a slow rhythm');
  pump(() => rig.journey.live()!.hottestK > 1240);
  rig.seconds(4);
  expect(prompt()).not.toContain('wants air');
});

it('the first outline P shows is that of the piece', () => {
  items().change(pick().id, { piece: { ...pick().piece, guide: null } });
  lay(1300);
  rig.press('KeyP');
  rig.frame(2);
  expect(rig.said.at(-1)).toContain('Guide: Pick');
});

it('the ledger stays shut while the bar is held up to be looked at', () => {
  lay(290);
  lift();
  rig.press('KeyI');
  rig.frame(2);
  expect(rig.place().at()).toBe('inspect');
  rig.press('Tab');
  rig.frame(2);
  expect(rig.state().work).toBeNull();
  expect(rig.said.at(-1)).toBe('Step back from the work first.');
  rig.press('KeyI');
  rig.press('Tab');
  rig.frame(2);
  expect(rig.state().work).toBe('ledger');
  rig.press('Tab');
  rig.frame(2);
  expect(rig.state().work).toBeNull();
});

it('with the steady view on, a blow at the anvil does not knock the eyes', () => {
  const kick = vi.spyOn(rig.host.cameraRig, 'kick');
  lay(1300);
  rig.swing(0.8);
  rig.seconds(0.5);
  expect(kick).toHaveBeenCalledTimes(1);
  const now = rig.host.settings.current();
  vi.spyOn(rig.host.settings, 'current').mockReturnValue({ ...now, steadyView: true });
  rig.swing(0.8);
  rig.seconds(0.5);
  expect(kick).toHaveBeenCalledTimes(1);
});

it('a piece that an older save calls finished is worked on like any other', () => {
  const { piece } = pick();
  items().change(pick().id, { piece: { ...piece, status: { ...piece.status, finished: true } } });
  lay(1300);
  expect(rig.journey.live()!.piece.status.finished).toBe(false);
  expect(prompt()).not.toContain('finished');
});
