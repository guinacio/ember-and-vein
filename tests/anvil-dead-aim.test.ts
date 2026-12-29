/**
 * docs/18 U14: where a blow would move nothing (the aim lifted over the step, or held up by a prop), the advice line
 * named dies and blows the anvil would not take. It now gives the way out, in the dead blow's own words, and keeps
 * them while nothing they read changes. With a guide it gives the way out only if a blow is worth striking once it is
 * taken (review of round 6), and otherwise says where the work is.
 */
import { describe, expect, it } from 'vitest';
import { STOCK } from '../src/contracts/constants';
import type { StationHud } from '../src/core/stations/station';
import { createDeadAim, type DeadAimAsk } from '../src/core/stations/nextBlow';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { AIM_M_PER_PX } from '../src/game/stations/anvil';
import { ANVIL_HOME } from '../src/game/pose';
import { rig } from './helpers/anvilRig';
import { swordAt17 } from './helpers/replayBars';

const advice = (hud: StationHud) => hud.anvil?.advice;
const under = (hud: StationHud) => hud.anvil?.support?.label ?? '';
const aimM = (r: ReturnType<typeof rig>) => (r.anvil.debugState() as { aimM: number }).aimM;
/** Words that would send the player to a die, a blow or a turn of the bar. */
const BLOW_WORDS = /peen|\bR\b|strike|Press \d|Tap it|too thick|too wide|too narrow|too thin/;

describe('a dead aim gets the way out, not blow advice (docs/18 U14)', () => {
  /** Slides the bar with `key` until the aim lies over something else than it does now. */
  const slideWhile = (r: ReturnType<typeof rig>, key: 'KeyA' | 'KeyD', here: RegExp) => {
    let hud = r.tick();
    for (let n = 0; n < 240 && here.test(under(hud)); n++) hud = r.hold(key, 1);
    return hud;
  };

  it('over the step: the line says to slide toward the heel, as the dead blow does, and the guide comes back on the face', () => {
    const r = rig();
    r.store.setGuide('Knife');
    // Aimed on the blade, and slid toward the horn until that part hangs over the step, 35 mm below the face.
    r.aim((0.2 - aimM(r)) / AIM_M_PER_PX);
    expect(advice(r.read())).toMatch(/too thick.*: .*strike/);
    slideWhile(r, 'KeyA', /anvil face|near edge|far edge/);
    r.hold('KeyA', 5);
    let hud = r.read();
    expect(under(hud)).toMatch(/^Lifted \d+ mm off the step$/);
    const way = advice(hud)!;
    expect(way).toMatch(/slide the bar toward the heel \(D\)/);
    expect(way).not.toMatch(BLOW_WORDS);
    // The dead blow says the same words.
    const shape = r.store.piece().shape.section.slice();
    r.blow();
    expect(r.store.piece().shape.section).toEqual(shape);
    expect(r.remarks.at(-1)).toBe(way);
    // While D is held the words stand, until the aim lies on the face; then the guide's advice is there again.
    hud = r.hold('KeyD', 1);
    expect(under(hud)).toMatch(/off the step$/);
    expect(advice(hud)).toBe(way);
    slideWhile(r, 'KeyD', /step/);
    hud = r.read();
    expect(under(hud)).toMatch(/anvil face/);
    expect(advice(hud)).toMatch(/too thick.*: .*strike/);
  });

  it('aimed at the handle over the step, with a guide: the line sends the aim to the work, not the bar along the anvil', () => {
    const r = rig();
    r.aim(-1e6);
    const hud = r.read();
    expect(under(hud)).toMatch(/^Lifted \d+ mm off the step$/);
    expect(hud.anvil!.stats).toMatch(/Outside pattern$/);
    expect(advice(hud)).toMatch(/^Outside the guide: the most to do is \d+ cm toward the free end$/);
  });

  it.each([null, 'Spatula'] as const)('past the heel, over nothing: the line and the dead blow name A, which brings it back (guide: %s)', (guide) => {
    // Before, "the blow has no anvil to work against" and no key: a player who did as told stood there until the bar was cold.
    const r = rig();
    r.store.setGuide(guide);
    r.aim((0.29 - aimM(r)) / AIM_M_PER_PX);
    slideWhile(r, 'KeyD', /anvil/);
    let hud = r.read();
    expect(under(hud)).toBe('Nothing under it here');
    expect(advice(hud)).toBe('Nothing under the bar there — hold A to slide it back over the face.');
    r.blow();
    expect(r.remarks.at(-1)).toBe(advice(hud));
    slideWhile(r, 'KeyA', /Nothing/);
    hud = r.read();
    expect(under(hud)).toMatch(/anvil face/);
    if (guide) expect(advice(hud)).toMatch(/strike/);
    else expect(advice(hud)).toBeUndefined();
  });

  it('in Freehand too: the way out takes the place of the parting warning\'s empty line', () => {
    const r = rig();
    r.store.setGuide(null);
    expect(advice(r.tick())).toBeUndefined();
    expect(advice(r.aim(-1e6))).toMatch(/slide the bar toward the heel \(D\)/);
  });

  it('held up by a prop over the face: the line names the prop and the way out the solver found, as the remark does', () => {
    const sword = swordAt17();
    const r = rig();
    r.store.load({ ...newPiece('highCarbon'), shape: sword.shape, guide: 'Short sword' }, 'anvil');
    r.anvil.reset(r.store.piece());
    r.tick();
    // The bar as the replay left it: turned over (Q twice), the aim at 0.1745 m, at the home pose.
    r.press('KeyQ');
    r.press('KeyQ');
    for (let n = 0; n < 60; n++) r.tick();
    r.aim((0.1745 - aimM(r)) / AIM_M_PER_PX);
    const hud = r.read();
    expect(under(hud)).toMatch(/^Lifted \d+ mm: the end holds it up$/);
    const way = advice(hud)!;
    expect(way).toBe('The end holds the bar up off the face — turn it over (Q twice) and it lies flat.');
    r.blow();
    expect(r.remarks.at(-1)).toBe(way);
  });
});

describe('the dead aim\'s words are kept while nothing they read changes', () => {
  const ask = (patch: Partial<DeadAimAsk> = {}): DeadAimAsk => ({
    pose: { ...ANVIL_HOME }, rollRad: 0, rollTargetRad: 0, station: 3, grip: { ...TANG_GRIP }, ...patch,
  });

  it('says them once for the same bar, pose, rolls, station and grip, and afresh when any of them changes', () => {
    const dead = createDeadAim();
    const shape = forge.createStock(STOCK);
    let said = 0;
    const say = () => `way ${++said}`;
    expect(dead.words(shape, ask(), say)).toBe('way 1');
    expect(dead.words(shape, ask(), say)).toBe('way 1');
    // A copy of the same outline is the same bar.
    expect(dead.words(forge.createStock(STOCK), ask(), say)).toBe('way 1');
    expect(said).toBe(1);
    const changes: Partial<DeadAimAsk>[] = [
      { pose: { ...ANVIL_HOME, x: ANVIL_HOME.x + 0.01 } }, { pose: { ...ANVIL_HOME, z: 0.01 } },
      { pose: { ...ANVIL_HOME, tiltRad: 0.05 } }, { rollRad: 0.1 }, { rollTargetRad: Math.PI }, { station: 4 },
      { grip: { end: 'tip', fromEndM: 0 } }, { grip: { ...TANG_GRIP, fromEndM: 0.02 } },
    ];
    for (const patch of changes) {
      const before = said;
      dead.words(shape, ask(patch), say);
      expect(said, JSON.stringify(patch)).toBe(before + 1);
      dead.words(shape, ask(), say);
    }
    // The bar changed in place, as a blow changes it.
    const before = said;
    shape.section[0] = shape.section[0]! * 0.9;
    dead.words(shape, ask(), say);
    expect(said).toBe(before + 1);
    dead.clear();
    dead.words(shape, ask(), say);
    expect(said).toBe(before + 2);
  });
});
