/**
 * The fit's change on the anvil panel (playtest F1): "(+1.2)" is what the blow just struck did, and nothing else.
 * And the panel's title says which face is up (round 3).
 * The anvil controller runs against a stand-in world, billet rig and hammer, with the engine's frame order played:
 * step, its effects through the one applier, pose, then the HUD.
 */
import { describe, expect, it } from 'vitest';
import type { StationHud } from '../src/core/stations/station';
import { abrade } from '../src/forge/bench';
import { fit } from '../src/forge/patterns';
import { HAMMERING } from '../src/game/hammering';
import { stripTitle, turnedOver } from '../src/core/stations/anvil';
import { rig, title } from './helpers/anvilRig';

/** The "(+1.2)" after the fit on the panel, or null. */
const change = (hud: StationHud): string | null => /fit (\([+-]\d+\.\d\))/.exec(hud.anvil?.name ?? '')?.[1] ?? null;
const percent = (hud: StationHud): number => Number(/(\d+\.\d)% fit/.exec(hud.anvil?.name ?? '')?.[1]);

describe('the fit change on the anvil panel', () => {
  it('shows what the blow just struck did, and no change after a blow that moved nothing', () => {
    const r = rig();
    const before = percent(r.tick());
    const struck = r.blow();
    expect(percent(struck)).toBeGreaterThan(before);
    expect(change(struck)).toBe(`(+${(percent(struck) - before).toFixed(1)})`);
    // It stays while nothing else happens: it is still the last blow's.
    expect(change(r.tick())).toBe(change(struck));
    // Aimed by the tongs, where the bar hangs over the step: the blow lands with no energy and moves nothing. The fit
    // is where it was, and the panel claims no progress for it.
    r.aim(-1e6);
    const shape = r.store.piece().shape.section.slice();
    const dead = r.blow();
    expect(r.anvil.debugState()).toMatchObject({ aimM: HAMMERING.jawClearM, lastHit: 0 });
    expect(r.store.piece().shape.section).toEqual(shape);
    expect(percent(dead)).toBe(percent(struck));
    expect(change(dead)).toBeNull();
  });

  it('does not report bench work between visits as a blow', () => {
    const r = rig();
    r.tick();
    expect(change(r.blow())).not.toBeNull();
    // Off to the vise: a file takes 1 mm off one edge of the blade's stations. The fit moves without a blow.
    r.anvil.exit(r.frame());
    r.store.move('vise');
    const before = fit(r.store.piece().shape, 'Spatula');
    const pass = abrade(r.store.piece().shape, { fromM: 0.15, toM: 0.28, nu: 1, nv: 0, depthM: 0.002, minEdgeM: 0 });
    r.store.remove(pass.shape, pass.source, pass.slots);
    expect(Math.abs(fit(r.store.piece().shape, 'Spatula') - before)).toBeGreaterThan(0.002);
    r.store.move('anvil');
    r.anvil.enter(r.frame(), 'roam');
    expect(change(r.tick())).toBeNull();
    // And the next blow is reported from where the bench left it.
    const struck = r.blow();
    expect(change(struck)).not.toBeNull();
  });

  it('reports nothing but a blow as one: a fit moved by other work at the anvil drops the last blow\'s change', () => {
    const r = rig();
    r.tick();
    expect(change(r.blow())).not.toBeNull();
    const pass = abrade(r.store.piece().shape, { fromM: 0.15, toM: 0.28, nu: 1, nv: 0, depthM: 0.001, minEdgeM: 0 });
    r.store.remove(pass.shape, pass.source, pass.slots);
    expect(change(r.tick())).toBeNull();
  });
});

describe('the strip title says which face is up (round 3 item 3)', () => {
  it('nothing on the square stock; "bar flat" once blows make it plainly wide; "bar on edge" the frame Q turns it', () => {
    const r = rig();
    expect(title(r.tick())).toBe('Side view');
    // Flat blows at the aim thin the bar and widen it, until it is 1.3 times as wide as it is thick there.
    let hud = r.tick();
    for (let blows = 0; blows < 40 && title(hud) === 'Side view'; blows++) hud = r.blow();
    expect(title(hud)).toBe('Side view  ·  bar flat');
    // Q: the title reads off the roll asked for, so it names the edge while the bar is still turning on screen.
    hud = r.press('KeyQ');
    const shown = (r.anvil.debugState() as { bar: { rollRad: number } }).bar.rollRad;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(Math.PI / 4);
    expect(title(hud)).toBe('Width  ·  bar on edge');
    // X squares the roll and keeps the edge up; Q lays it on its other face, and the title says so (docs/18 U10).
    expect(title(r.press('KeyX'))).toBe('Width  ·  bar on edge');
    expect(title(r.press('KeyQ'))).toBe('Side view  ·  bar flat, turned over');
    // On round: the third quarter is the bar's other edge, the fourth the side it started with.
    expect(title(r.press('KeyQ'))).toBe('Width  ·  bar on its other edge');
    expect(title(r.press('KeyQ'))).toBe('Side view  ·  bar flat');
  });

  // docs/18 U10: after Q Q the title read just as before, so nothing said the bar was turned over.
  it('says "turned over" after Q Q, alone on the square stock, and counts the bar\'s own faces held by either end', () => {
    const r = rig();
    r.tick();
    r.press('KeyQ');
    expect(title(r.press('KeyQ'))).toBe('Side view  ·  turned over');
    r.press('KeyQ');
    expect(title(r.press('KeyQ'))).toBe('Side view');
    expect(turnedOver({ end: 'tang', fromEndM: 0 }, Math.PI)).toBe(true);
    expect(turnedOver({ end: 'tang', fromEndM: 0 }, -Math.PI / 2)).toBe(true);
    expect(turnedOver({ end: 'tang', fromEndM: 0 }, Math.PI / 2)).toBe(false);
    expect(turnedOver({ end: 'tang', fromEndM: 0 }, 2 * Math.PI)).toBe(false);
    // Held by the tip, the same roll shows the bar's other side: one Q is its other edge.
    expect(turnedOver({ end: 'tip', fromEndM: 0 }, Math.PI / 2)).toBe(true);
    expect(turnedOver({ end: 'tip', fromEndM: 0 }, -Math.PI / 2)).toBe(false);
    expect(stripTitle('width', 'edge', true)).toBe('Width  ·  bar on its other edge');
    expect(stripTitle('height', 'flat', true)).toBe('Side view  ·  bar flat, turned over');
    expect(stripTitle('height', null, true)).toBe('Side view  ·  turned over');
    expect(stripTitle('width', 'edge')).toBe('Width  ·  bar on edge');
  });

  it('on the panel, held by the tip, one Q shows the bar\'s other edge; held by the tang, its first', () => {
    const r = rig();
    let hud = r.tick();
    for (let blows = 0; blows < 40 && title(hud) === 'Side view'; blows++) hud = r.blow();
    expect(title(hud)).toBe('Side view  ·  bar flat');
    // G tapped: the tip in the tongs, the same metal at the aim, the same face up.
    hud = r.hold('KeyG', 1);
    expect(r.store.piece().grip.end).toBe('tip');
    expect(title(hud)).toBe('Side view  ·  bar flat');
    expect(title(r.press('KeyQ'))).toBe('Width  ·  bar on its other edge');
    // Back to the tang (the roll stays the hand's): now the same quarter shows the edge the tang-held Q showed.
    r.hold('KeyG', 1);
    expect(r.store.piece().grip.end).toBe('tang');
    expect(title(r.tick())).toBe('Width  ·  bar on edge');
  });
});

/**
 * The face the advice line says is up now: "strike flat" means it lies flat, "Q, then strike the edge" means a
 * quarter turn stands it on edge, so it lies flat now. Null when the line names no face.
 */
const adviceLie = (hud: StationHud): 'flat' | 'edge' | null => {
  const said = /(Q, then )?strike (flat|the edge)/.exec(hud.anvil?.advice ?? '');
  if (!said) return null;
  const face = said[2] === 'flat' ? 'flat' : 'edge';
  return said[1] ? (face === 'flat' ? 'edge' : 'flat') : face;
};
const titleLie = (hud: StationHud): 'flat' | 'edge' | null =>
  /bar flat/.test(title(hud) ?? '') ? 'flat' : /bar on (its other )?edge/.test(title(hud) ?? '') ? 'edge' : null;

describe('the advice line and the title mean the same face by "flat" (round 3b item 2)', () => {
  it('struck on edge from the stock until the section is oblong: both say it lies flat, and both follow the Q', () => {
    // The chisel player's nine blows: a Knife guide, Q once, then the face again and again on what was the edge.
    const r = rig();
    r.store.setGuide('Knife');
    r.press('KeyQ');
    let hud = r.tick();
    for (let blows = 0; blows < 40 && titleLie(hud) === null; blows++) hud = r.blow();
    // So narrow for its thickness, the station wants the peen along the bar (strike v2 phase B), and the line names
    // the face to strike only with that die in hand: R twice takes it up.
    r.press('KeyR');
    r.press('KeyR');
    hud = r.read();
    // Edge blows narrowed the guide's width and thickened it: the thickness is now the broad face, and it is up.
    expect(title(hud)).toBe('Width  ·  bar flat');
    expect(hud.anvil?.advice).toMatch(/Q, then strike the edge/);
    expect(adviceLie(hud)).toBe('flat');
    // Q: the title says it is on edge, and the advice strikes it as it lies.
    r.press('KeyQ');
    hud = r.read();
    expect(titleLie(hud)).toBe('edge');
    expect(adviceLie(hud)).toBe('edge');
    expect(hud.anvil?.advice).not.toMatch(/Q, then/);
  });
});
