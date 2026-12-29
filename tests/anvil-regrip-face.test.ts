/**
 * docs/18 U1 (the user's decision): after G the aim keeps to the same metal, so on a bar worked near its free end it
 * lands by the jaws, and at the home pose that stretch hangs over the step, 35 mm below the face. The tap now slides
 * the bar toward the heel by the least amount that lays the aim on the face itself, and says so; where no slide in reach does, it does not slide.
 */
import { describe, expect, it } from 'vitest';
import { STRIKE_ENERGY_J } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { solveContact, strikeMovesMetal, strikeSupport, supportKind } from '../src/game/contact';
import { ANVIL_HOME } from '../src/game/pose';
import { AIM_M_PER_PX, END_REMARK_SET_DOWN, stationAt } from '../src/game/stations/anvil';
import { ANVIL_GEOMETRY } from '../src/world/layout';
import { rig } from './helpers/anvilRig';
import { drawnTo } from './helpers/madePieces';

type Debug = { aimM: number; lastHit: number; bar: { x: number; z: number; tiltRad: number; rollRad: number } };
const debug = (r: ReturnType<typeof rig>) => r.anvil.debugState() as Debug;

/** The aim as the solver rests it with the bar at x: resting on the face itself, as the slide asks, or not. */
function onTheFaceAt(r: ReturnType<typeof rig>, x: number): boolean {
  const piece = r.store.piece(), { bar, aimM } = debug(r);
  const pose = { x, z: bar.z, tiltRad: bar.tiltRad };
  const at = stationAt(piece.shape, aimM);
  const contact = solveContact(piece.shape, piece.grip, pose, bar.rollRad, ANVIL_GEOMETRY);
  const support = strikeSupport(piece.shape, piece.grip, pose, contact, at);
  const kind = supportKind(contact.support[at]!);
  return (support === 'touching' || support === 'bridged') && (kind === 'face' || kind === 'nearEdge' || kind === 'farEdge');
}

describe('G sets the aim back on the face when it would hang over the step (docs/18 U1)', () => {
  it('fresh stock, the default aim: the tap slides the bar just onto the anvil, the aim on the same metal, and a blow moves it', () => {
    const r = rig();
    r.tick();
    const before = debug(r);
    expect(before.bar.x).toBe(ANVIL_HOME.x);
    const hud = r.hold('KeyG', 1);
    const after = debug(r);
    const piece = r.store.piece();
    expect(piece.grip.end).toBe('tip');
    // The same metal under the aim, measured from the tang; the bar slid toward the heel, nothing else moved.
    expect(after.aimM).toBe(before.aimM);
    expect(after.bar.x).toBeGreaterThan(ANVIL_HOME.x);
    expect(after.bar.z).toBe(before.bar.z);
    expect(after.bar.tiltRad).toBe(before.bar.tiltRad);
    expect(hud.anvil!.support!.label).not.toMatch(/step/);
    expect(r.remarks.at(-1)).toBe(END_REMARK_SET_DOWN.tip);
    // The least slide: the aim rests on the face, and a millimetre short of it, it does not.
    expect(onTheFaceAt(r, after.bar.x)).toBe(true);
    expect(onTheFaceAt(r, after.bar.x - 0.001)).toBe(false);
    // The next blow lands with its energy and moves the metal.
    const section = piece.shape.section.slice();
    r.blow();
    expect(debug(r).lastHit).toBeGreaterThan(STRIKE_ENERGY_J.light);
    expect(r.store.piece().shape.section).not.toEqual(section);
  });

  it('leaves the pose alone, and says only which end, when the aim lands on the face anyway', () => {
    const r = rig();
    r.tick();
    // An aim 0.1 m from the tip: taken by the tip, it lies 0.1 m from the jaws, over the face.
    const lengthM = forge.lengthM(r.store.piece().shape);
    r.aim((lengthM - 0.1 - debug(r).aimM) / AIM_M_PER_PX);
    const x = debug(r).bar.x;
    r.hold('KeyG', 1);
    expect(r.store.piece().grip.end).toBe('tip');
    expect(debug(r).bar.x).toBe(x);
    expect(r.remarks.at(-1)).toBe('You take the tip end in the tongs.');
    const piece = r.store.piece(), { bar, aimM } = debug(r);
    const pose = { x: bar.x, z: bar.z, tiltRad: bar.tiltRad };
    const contact = solveContact(piece.shape, piece.grip, pose, bar.rollRad, ANVIL_GEOMETRY);
    expect(strikeMovesMetal(strikeSupport(piece.shape, piece.grip, pose, contact, stationAt(piece.shape, aimM)))).toBe(true);
  });

  it('a tap back to the tang with the aim already on the face leaves the pose where the first tap put it', () => {
    const r = rig();
    r.tick();
    r.hold('KeyG', 1);
    const x = debug(r).bar.x;
    r.hold('KeyG', 1);
    expect(r.store.piece().grip.end).toBe('tang');
    expect(debug(r).bar.x).toBe(x);
    expect(r.remarks.at(-1)).toBe('You take the tang end in the tongs.');
  });

  // Review of docs/18: slid by the first x where the aim counted as on the anvil, a bar worked out over the horn
  // stopped with the aim on the horn, or proud over the step, and the remark still said \"set it back on the face\".
  it('worked over the horn, the tap lays the aim on the face itself, or does not slide and says only which end', () => {
    for (const [aimM, frames] of [[0.045, 94], [0.09, 94], [0.06, 105]] as const) {
      const r = rig();
      r.tick();
      r.hold('KeyA', frames);
      r.aim((aimM - debug(r).aimM) / AIM_M_PER_PX);
      const x = debug(r).bar.x;
      expect(x, 'over the horn').toBeLessThan(-0.6);
      const hud = r.hold('KeyG', 1);
      const said = r.remarks.at(-1);
      const where = `aim ${aimM}: ${said} / ${hud.anvil!.support!.label}`;
      if (said === END_REMARK_SET_DOWN.tip) {
        expect(onTheFaceAt(r, debug(r).bar.x), where).toBe(true);
        expect(hud.anvil!.support!.label, where).toMatch(/anvil/);
        expect(hud.anvil!.support!.label, where).not.toMatch(/above|horn|step/);
        r.blow();
        expect(r.remarks.at(-1) ?? '', where).not.toMatch(/down (onto|toward) the (step|horn)/);
        expect(debug(r).lastHit, where).toBeGreaterThan(STRIKE_ENERGY_J.light);
      } else {
        expect(said, where).toBe('You take the tip end in the tongs.');
        expect(debug(r).bar.x, where).toBe(x);
      }
    }
  });
});

it.each([false, true])('where the tongs have gone up after the hammer they do not keep the bar off the face (a Journey: %s)', (tools) => {
  const r = rig(1250, { tools });
  // A short drill in the tongs by its struck end, worked near its edge: there a Journey's hand holds the tongs up.
  r.store.load({ ...drawnTo('Drill', 0.22).piece, grip: { end: 'tang', fromEndM: r.store.piece().grip.fromEndM } }, 'anvil');
  r.tick();
  r.aim((0.85 * 0.22 - debug(r).aimM) / AIM_M_PER_PX);
  for (let i = 0; i < 60; i++) r.tick();
  expect(debug(r).bar.tiltRad > 0.01).toBe(tools);
  r.hold('KeyG', 1);
  expect(r.remarks.at(-1)).toBe(END_REMARK_SET_DOWN.tip);
  expect(debug(r).bar.x).toBeGreaterThan(ANVIL_HOME.x);
  for (let i = 0; i < 60; i++) r.tick();
  const section = r.store.piece().shape.section.slice();
  r.blow();
  expect(r.store.piece().shape.section).not.toEqual(section);
});
