/**
 * Replay fix H1 (docs/16): the hearth reads. The wheel's direction and the length in the fire, what the wheel says,
 * the draw going back to full depth on each bury, the magnet's hint, and the heat strip with its colour name,
 * through the roam controller and the HUD.
 */
import { describe, expect, it } from 'vitest';
import { BILLET, STOCK, STEELS } from '../src/contracts/constants';
import type { HeatReadout } from '../src/contracts/presentation';
import type { StationEffect } from '../src/contracts/station';
import type { Workpiece } from '../src/contracts/workpiece';
import { createHands } from '../src/core/stations/hands';
import { createRoam } from '../src/core/stations/roam';
import type { StationFrame } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { buryInHearth, HEARTH_HELD_M, hearthStandOffM, JAW_CLEAR_M, lengthInFireM, restingHands } from '../src/game/hands';
import { BELLOWS_NOTE } from '../src/game/bellows';
import { alongLength, drawRemark, FORGING_HEAT_K, hearthPrompt, heatLabel, heatName } from '../src/game/heat';
import {
  stationSpan, COOLED_REMARK, LEAVE_IN_REMARK, LIFTED_GLOWING_REMARK, LIFTED_HARDENING_REMARK, STILL_HARDENING_REMARK,
} from '../src/game/quench';
import { placementFor, promptFor } from '../src/game/session';
import { magnetRemark } from '../src/game/stations/roam';
import { SimEngine } from '../src/sim/simCore';
import { createHud } from '../src/ui';
import { coalsEdgePx, HEAT_W, heatColour } from '../src/ui/anvilDraw';

const N = BILLET.stations;
const C = (celsius: number) => celsius + 273.15;

describe('heat names and the hearth label', () => {
  it('names the forge colours, and "too hot" within 30 K of the burn point', () => {
    expect(heatName(600)).toBe('black');
    expect(heatName(C(600))).toBe('dull red');
    expect(heatName(C(800))).toBe('cherry');
    expect(heatName(C(1010))).toBe('orange');
    expect(heatName(C(1150))).toBe('yellow');
    expect(heatName(C(1260))).toBe('white-gold');
    expect(heatName(1529, 1560)).toBe('white-gold');
    expect(heatName(1531, 1560)).toBe('too hot');
  });

  it('reads like "orange · tip 1010 °C · middle 640 °C · forging heat"', () => {
    const strip = new Float32Array(N).fill(C(500));
    strip[N >> 1] = C(640);
    strip[N - 1] = C(1010);
    expect(heatLabel(strip, 1620)).toBe('orange · tip 1010 °C · middle 640 °C · forging heat');
    expect(heatLabel(strip, 1620, 'tang')).toBe('orange · tang 1010 °C · middle 640 °C · forging heat');
  });

  // docs/18 U13: the hearth said a colour and temperatures but never that the bar was ready, and the bellows note's
  // "white-gold" read as the bar's target, 10 K short of too hot for high-carbon steel.
  it('says "forging heat" from orange at the free end up to the too-hot band, and not otherwise', () => {
    const strip = (endK: number) => {
      const s = new Float32Array(N).fill(C(500));
      s[N - 1] = endK;
      return s;
    };
    expect(FORGING_HEAT_K).toBe(1170);
    expect(heatName(FORGING_HEAT_K - 1)).toBe('cherry');
    expect(heatName(FORGING_HEAT_K)).toBe('orange');
    expect(heatLabel(strip(1200), 1560)).toMatch(/ · forging heat$/);
    expect(heatLabel(strip(1100), 1560)).not.toContain('forging heat');
    // White-gold is still forging heat for mild steel (burns at 1620 K)...
    expect(heatLabel(strip(1529), 1620)).toBe('white-gold · tip 1260 °C · middle 500 °C · forging heat');
    // ...but within NEAR_BURN_K of high-carbon's 1560 K it is too hot, and only that.
    const tooHot = heatLabel(strip(1531), 1560);
    expect(tooHot).toMatch(/^too hot · /);
    expect(tooHot).not.toContain('forging heat');
    // A hot spot further up does not make a cold free end ready.
    const spot = strip(C(700));
    spot[N >> 1] = 1300;
    expect(heatLabel(spot, 1620)).not.toContain('forging heat');
  });

  it('the bellows note sends the coals to white-gold and the bar to orange to yellow', () => {
    expect(BELLOWS_NOTE).toBe(
      "A note on the bellows post: “Pump slow and steady till the coals' heart glows white-gold; the bar is ready at orange to yellow.”");
  });

  it('lays the stations out evenly along the length, from the tongs', () => {
    const values = Float32Array.from({ length: 4 }, (_, i) => i);
    expect([...alongLength(values, [1, 1, 1, 1], true, new Float32Array(4))]).toEqual([0, 1, 2, 3]);
    expect([...alongLength(values, [1, 1, 1, 1], false, new Float32Array(4))]).toEqual([3, 2, 1, 0]);
    // A drawn-out last station covers half the bar's length, so half the strip.
    expect([...alongLength(values, [1, 1, 1, 3], true, new Float32Array(6))]).toEqual([0, 1, 2, 3, 3, 3]);
  });
});

describe('the hearth prompt and the wheel', () => {
  it('names only the directions that move the bar, and the length in the fire', () => {
    expect(hearthPrompt({ inFireM: 0.21, canDeeper: false, canDrawBack: true }))
      .toBe('LMB — pump bellows   ·   Wheel down — draw it back   ·   Shift — look closer   ·   E — take the bar   ·   21 cm in the fire');
    expect(hearthPrompt({ inFireM: 0.1, canDeeper: true, canDrawBack: true })).toContain('Wheel up — deeper, down — draw back');
    expect(hearthPrompt({ inFireM: 0.03, canDeeper: true, canDrawBack: false })).toContain('Wheel up — push it deeper');
    expect(hearthPrompt({ inFireM: 0.03, canDeeper: false, canDrawBack: false })).not.toContain('Wheel');
    // The prompt the readouts report has no hold to read: the same words without the wheel or the length.
    expect(promptFor({ location: 'hearth', lit: true }, 'hearth')).toBe(hearthPrompt());
    expect(hearthPrompt()).not.toContain('Wheel');
  });

  it('says what changed, or why nothing did', () => {
    expect(drawRemark(0.01, 0.01, 0.185, 0.165)).toBe('Drawn back: 19 cm in the coals.');
    expect(drawRemark(-0.01, -0.01, 0.195, 0.165)).toBe('Pushed in: 20 cm in the coals.');
    expect(drawRemark(-0.01, 0, 0.195, 0.165)).toBe('That is as deep as the tongs allow: 20 cm in the coals.');
    expect(drawRemark(0.01, 0, 0.03, 0.165)).toBe('That is as far back as it goes: 3 cm in the coals.');
    expect(drawRemark(0.01, 0, 0.03, 0)).toBe('Too short to draw back: 3 cm in the coals.');
    expect(drawRemark(0, 0, 0.195, 0.165)).toBeNull();
  });

  it('the length in the fire is what the heat solver covers', () => {
    for (const [lengthM, bite, draw] of [[0.3, 0, 0], [0.3, 0, 0.05], [0.315, 0.04, 0.02], [0.16, 0.064, 0]] as const) {
      const grip = { ...TANG_GRIP, fromEndM: bite };
      const { from01 } = placementFor('hearth', 0, grip, lengthM, draw);
      expect(lengthInFireM(draw, lengthM, bite)).toBeCloseTo((1 - from01) * lengthM, 9);
    }
    expect(lengthInFireM(0, 0.3)).toBeCloseTo(0.3 - HEARTH_HELD_M, 12);
  });

  it('a new bury starts at full depth', () => {
    expect(buryInHearth({ ...restingHands, hearthDrawM: 0.12 }).hearthDrawM).toBe(0);
    expect(buryInHearth(restingHands)).toBe(restingHands);
  });

  it('the magnet\'s "heat the rest" says how when the bar was drawn back', () => {
    expect(magnetRemark(0, 1, true)).toBe('The tip lets go; further up the magnet still snaps. Heat the rest — push it deeper in the coals.');
    expect(magnetRemark(0, 1)).toBe('The tip lets go; further up the magnet still snaps. Heat the rest.');
    expect(magnetRemark(1, 1, true)).toMatch(/snaps/);
  });
});

/** The roam controller with stand-ins for the world, the rig and the input. */
function roamRig() {
  const hands = createHands();
  const roam = createRoam({
    world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
    player: { x: 0, z: 0, yaw: 0, pitch: 0 },
    billet: { place() {} },
    hands,
    findTarget: () => null,
    plunge: () => 'edge',
  });
  const frame = (f: { location: StationFrame['location']; target: StationFrame['target'];
    piece?: Workpiece; sim?: SimEngine | null; press?: string; wheel?: number; active?: boolean }): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active: f.active ?? true, camera: {} as never, lit: true,
    location: f.location, target: f.target, piece: f.piece ?? newPiece(), snapshot: f.sim?.snapshot() ?? null,
    input: {
      look: () => ({ dx: 0, dy: 0 }), pressed: (code: string) => code === f.press, held: () => false,
      leftHeld: () => false, leftPressed: () => false, wheelDelta: () => f.wheel ?? 0,
    } as never,
  });
  return { hands, roam, frame };
}

const remarks = (effects: StationEffect[]) => effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));

/** A bar at `tempK` right through, all austenite, as it leaves the fire. */
function hotBar(steel: 'mild' | 'highCarbon', tempK: number, austenite = 1) {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: forge.summarize(forge.createStock(STOCK)), carbonPct: STEELS[steel].carbonPct });
  sim.bar.surfaceK.fill(tempK);
  sim.bar.coreK.fill(tempK);
  sim.phases.austenite.fill(austenite);
  sim.phases.peakAustenite.fill(1);
  return sim;
}

describe('the roam controller at the hearth', () => {
  it('a bar buried again goes in at full depth', () => {
    const { hands, roam, frame } = roamRig();
    hands.state = { ...hands.state, hearthDrawM: 0.12 };
    const step = roam.step(frame({ location: 'held', target: 'hearth', press: 'KeyE' }));
    expect(step.effects).toContainEqual({ type: 'move', to: 'hearth' });
    expect(hands.state.hearthDrawM).toBe(0);
    // Wheeling within one bury keeps the draw, as e2e/m1-handling expects.
    roam.step(frame({ location: 'hearth', target: 'hearth', wheel: 3 }));
    expect(hands.state.hearthDrawM).toBeCloseTo(0.03, 12);
  });

  it('the wheel says what it did, and the limit', () => {
    const { roam, frame } = roamRig();
    const at = (wheel: number) => remarks(roam.step(frame({ location: 'hearth', target: 'hearth', wheel })).effects);
    expect(at(3)).toEqual(['Drawn back: 17 cm in the coals.']);
    expect(at(-5)).toEqual(['Pushed in: 20 cm in the coals.']);
    expect(at(-1)).toEqual(['That is as deep as the tongs allow: 20 cm in the coals.']);
    expect(at(0)).toEqual([]);
  });

  it('a bar too short to draw back says so, and its prompt has no wheel', () => {
    const { roam, frame } = roamRig();
    // docs/18 H2: 6 cm, so that even the jaws' 3.5 cm stand-off leaves no more than 3 cm in the coals.
    const piece = { ...newPiece(), shape: forge.createStock({ ...STOCK, lengthM: 0.06 }) };
    expect(remarks(roam.step(frame({ location: 'hearth', target: 'hearth', piece, wheel: 1 })).effects))
      .toEqual(['Too short to draw back: 3 cm in the coals.']);
    expect(roam.hud(frame({ location: 'hearth', target: 'hearth', piece })).prompt).not.toContain('Wheel');
  });

  // docs/18 H2 (regression): a bar sawn to 17 cm, its bite clamped to 6.8 cm up, went only 3 cm into the fire: the
  // tongs kept a stock bar's 10.5 cm out of the coals, and the wheel said only "as deep as the tongs allow".
  it('a short sawn bar goes in as far as the tongs\' jaws allow, and the limit says how to put more in', () => {
    const lengthM = 0.1698, biteM = 0.068;
    const grip = { ...TANG_GRIP, fromEndM: biteM };
    expect(lengthInFireM(0, lengthM, biteM)).toBeGreaterThanOrEqual(0.05);
    expect((1 - placementFor('hearth', 0, grip, lengthM).from01) * lengthM).toBeCloseTo(lengthInFireM(0, lengthM, biteM), 12);
    expect(hearthStandOffM(lengthM, biteM)).toBeGreaterThanOrEqual(JAW_CLEAR_M);
    // Ordinary bars keep today's depth.
    expect(placementFor('hearth', 0, TANG_GRIP, 0.3).from01).toBeCloseTo(0.35, 12);
    expect(lengthInFireM(0, 0.3)).toBeCloseTo(0.195, 12);
    expect(hearthStandOffM(0.3, 0.05)).toBe(HEARTH_HELD_M);

    const { roam, frame } = roamRig();
    const piece = { ...newPiece(), shape: forge.createStock({ ...STOCK, lengthM }), grip };
    expect(remarks(roam.step(frame({ location: 'hearth', target: 'hearth', piece, wheel: -1 })).effects)).toEqual([
      'That is as deep as the tongs allow: 5 cm in the coals. To put more in, slide the tongs toward the end of the bar: hold G at the anvil.',
    ]);
    // Held at the very end there is nothing to slide: the limit says only that.
    expect(drawRemark(-0.01, 0, 0.195, 0.165, 0)).toBe('That is as deep as the tongs allow: 20 cm in the coals.');
  });

  it('the hearth prompt names the direction and the length in the fire', () => {
    const { roam, frame } = roamRig();
    expect(roam.hud(frame({ location: 'hearth', target: 'hearth' })).prompt)
      .toBe('LMB — pump bellows   ·   Wheel down — draw it back   ·   Shift — look closer   ·   E — take the bar   ·   20 cm in the fire');
  });

  it('shows the heat strip only while the bar is in the hearth and a snapshot exists', () => {
    const { hands, roam, frame } = roamRig();
    const sim = hotBar('mild', 1000);
    sim.bar.surfaceK[N - 1] = C(1010);
    const heat = roam.hud(frame({ location: 'hearth', target: null, sim })).heat as HeatReadout;
    expect(heat.strip).toHaveLength(N);
    expect(heat.strip[N - 1]).toBeCloseTo(C(1010), 3);
    expect(heat.label).toBe(`orange · tip 1010 °C · middle ${Math.round((1000 - 273.15) / 10) * 10} °C · forging heat`);
    expect(heat.inFire01).toBeCloseTo((STOCK.lengthM - HEARTH_HELD_M) / STOCK.lengthM, 6);
    hands.state = { ...hands.state, hearthDrawM: 0.05 };
    expect((roam.hud(frame({ location: 'hearth', target: 'hearth', sim })).heat as HeatReadout).inFire01)
      .toBeCloseTo((STOCK.lengthM - HEARTH_HELD_M - 0.05) / STOCK.lengthM, 6);
    expect(roam.hud(frame({ location: 'hearth', target: 'hearth', sim: null })).heat).toBeNull();
    expect(roam.hud(frame({ location: 'held', target: 'hearth', sim })).heat).toBeNull();
    expect(roam.hud(frame({ location: 'hearth', target: 'hearth', sim, active: false })).heat).toBeNull();
  });

  it('held at the tip, the strip still runs from the tongs and names the tang as the free end', () => {
    const { roam, frame } = roamRig();
    const sim = hotBar('mild', 900);
    sim.bar.surfaceK[0] = 1300;
    const piece = { ...newPiece(), grip: { ...TANG_GRIP, end: 'tip' as const } };
    const heat = roam.hud(frame({ location: 'hearth', target: 'hearth', piece, sim })).heat as HeatReadout;
    expect(heat.strip[N - 1]).toBeCloseTo(1300, 3);
    expect(heat.label).toMatch(/ · tang \d+ °C · /);
  });

  it('the magnet\'s hint follows the last heat\'s draw', () => {
    const { hands, roam, frame } = roamRig();
    const sim = hotBar('highCarbon', 1100);
    // The outer 3 cm non-magnetic (where the magnet touches), the body behind it cold and magnetic.
    sim.bar.surfaceK.fill(400);
    sim.phases.austenite.fill(0);
    for (let i = N - 5; i < N; i++) {
      sim.bar.surfaceK[i] = 1100;
      sim.phases.austenite[i] = 1;
    }
    hands.state = { ...hands.state, hearthDrawM: 0.1 };
    expect(remarks(roam.step(frame({ location: 'held', target: 'magnet', press: 'KeyE', sim })).effects))
      .toEqual([magnetRemark(0, 1, true)]);
  });
});

describe('the roam controller at the quench (replay fix Q1)', () => {
  it('a hot blade in the oil: leave it in, repeated on its interval; the prompt shows the hottest heat', () => {
    const { roam, frame } = roamRig();
    const sim = hotBar('highCarbon', 1100);
    const step = roam.step(frame({ location: 'oil', target: 'oil', sim }));
    expect(step.effects).toContainEqual({ type: 'remark', key: 'quenchLeaveIn', everyS: 8, text: expect.stringMatching(/still too hot to be hard/) });
    // docs/18 Q1: a full dip of stock puts 21 cm under; the wheel can only lift it.
    expect(roam.hud(frame({ location: 'oil', target: 'oil', sim })).prompt)
      .toBe('E — take the bar in the tongs   ·   Wheel down — lift it   ·   Q — only the tip (3 cm)   ·   21 cm under   ·   hottest 830 °C');
    expect(roam.hud(frame({ location: 'held', target: 'tub', sim })).prompt).toContain('·   hottest 830 °C');
  });

  it('a blade that sat below critical heat before it went in is told why once it turns soft, once a quench', () => {
    const { roam, frame } = roamRig();
    const piece = { ...newPiece('highCarbon'), shape: forge.createStock(STOCK) };
    // As the round-2 knife went in: below Ac1, still mostly austenite, its count toward pearlite well along.
    const sim = hotBar('highCarbon', 934, 0.92);
    sim.phases.incubation.fill(2.1);
    const tub = () => remarks(roam.step(frame({ location: 'tub', target: 'tub', piece, sim })).effects);
    expect(tub()).toEqual([expect.stringMatching(/still too hot to be hard/)]);
    sim.bar.surfaceK.fill(700);
    sim.phases.austenite.fill(0.1);
    expect(tub()).toEqual([COOLED_REMARK]);
    // Said once: the watch goes on to the rest, still above Ms.
    expect(tub()).toEqual([expect.stringMatching(/still too hot to be hard/)]);
    // Round 3: taken out before its verdict and put back, it is the same quench going on: not said again.
    expect(remarks(roam.step(frame({ location: 'held', target: 'tub', piece, sim })).effects)).toEqual([]);
    expect(tub()).toEqual([expect.stringMatching(/still too hot to be hard/)]);
    // Back in the fire, the quench is over; a dip of what is left (no austenite to speak of) is a new one and says
    // nothing of a late quench (review C5).
    roam.step(frame({ location: 'hearth', target: null, piece, sim }));
    expect(tub()).toEqual([]);
  });

  it('once hard and settled, says how hard, once, and finishes a worked piece with it (C6, C8)', () => {
    const { roam, frame } = roamRig();
    const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: true } };
    const sim = hotBar('highCarbon', 1100);
    roam.step(frame({ location: 'oil', target: 'oil', piece, sim }));
    // Cold, but a fifth of it still austenite that will turn as it cools on to the oil: still hardening.
    sim.bar.surfaceK.fill(340);
    sim.phases.austenite.fill(0.2);
    sim.phases.martensite.fill(0.6);
    sim.tick += 1;
    const oil = () => roam.step(frame({ location: 'oil', target: 'oil', piece, sim })).effects;
    expect(remarks(oil())).toEqual([STILL_HARDENING_REMARK]);
    expect(oil().some((e) => e.type === 'status')).toBe(false);
    // Down at the oil's heat with what little austenite is left: settled.
    sim.phases.msLowK.fill(340);
    sim.phases.austenite.fill(0.01);
    sim.phases.martensite.fill(0.79);
    sim.tick += 1;
    const settled = oil();
    expect(settled).toContainEqual({ type: 'status', patch: { finished: true, decorativeGrip: false } });
    expect(remarks(settled)).toEqual([expect.stringMatching(/^Hard: about \d+ HRC at the edge\. Finished — H adds a grip at the anvil\.$/)]);
    // Dipped 3 cm deep (Q), it is the tip that is hard: an edge along the bar is not (review of round 6).
    const dipped = roamRig();
    dipped.roam.step(dipped.frame({ location: 'held', target: 'oil', piece, sim, press: 'KeyQ' }));
    const hot = hotBar('highCarbon', 1100);
    dipped.roam.step(dipped.frame({ location: 'oil', target: 'oil', piece, sim: hot }));
    expect(remarks(dipped.roam.step(dipped.frame({ location: 'oil', target: 'oil', piece, sim })).effects))
      .toEqual([expect.stringMatching(/^Hard: about \d+ HRC at the tip\. Finished/)]);
    // Once the store has the finish, nothing more is said.
    sim.tick += 20;
    const finished = { ...piece, status: { worked: true, finished: true, decorativeGrip: false } };
    expect(roam.step(frame({ location: 'oil', target: 'oil', piece: finished, sim })).effects).toEqual([]);
    expect(LEAVE_IN_REMARK).toMatch(/leave it in/);
  });

  it('on the frame the piece is taken out, no "leave it in" follows it, only what lifting it means (C9, round 3)', () => {
    const { roam, frame } = roamRig();
    const sim = hotBar('highCarbon', 1100);
    expect(remarks(roam.step(frame({ location: 'oil', target: 'oil', sim })).effects)).toHaveLength(1);
    const out = roam.step(frame({ location: 'oil', target: 'oil', sim, press: 'KeyE' })).effects;
    expect(out).toContainEqual({ type: 'move', to: 'held' });
    expect(remarks(out)).toEqual([LIFTED_GLOWING_REMARK]);
  });

  it('lifted out below Ms before its verdict, it is watched on in hand to the verdict and the finish (round 3)', () => {
    const { roam, frame } = roamRig();
    const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: true } };
    const sim = hotBar('highCarbon', 1100);
    roam.step(frame({ location: 'oil', target: 'oil', piece, sim }));
    // At 207 °C, below Ms (223 °C for 0.8 % C), half of it martensite: the rest turns as it cools on in the air.
    sim.bar.surfaceK.fill(480);
    sim.bar.coreK.fill(480);
    sim.phases.msLowK.fill(480);
    sim.phases.austenite.fill(0.4);
    sim.phases.martensite.fill(0.5);
    sim.tick += 1;
    const lift = roam.step(frame({ location: 'oil', target: 'oil', piece, sim, press: 'KeyE' })).effects;
    expect(remarks(lift)).toEqual([LIFTED_HARDENING_REMARK]);
    // In hand, still hardening: nothing tells it to go back in.
    const held = () => roam.step(frame({ location: 'held', target: null, piece, sim })).effects;
    expect(held()).toEqual([]);
    sim.bar.surfaceK.fill(340);
    sim.bar.coreK.fill(340);
    sim.phases.msLowK.fill(310);
    sim.phases.austenite.fill(0.01);
    sim.phases.martensite.fill(0.89);
    sim.tick += 1;
    const settled = held();
    expect(settled).toContainEqual({ type: 'status', patch: { finished: true, decorativeGrip: false } });
    expect(remarks(settled)).toEqual([expect.stringMatching(/^Hard: about \d+ HRC at the edge\. Finished — H adds a grip at the anvil\.$/)]);
  });

  /** A worked piece quenched in the oil to its verdict and finish; returns the rig and the stepping helpers. */
  function quenchedToFinish() {
    const rig = roamRig();
    const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: true } };
    const sim = hotBar('highCarbon', 1100);
    rig.roam.step(rig.frame({ location: 'oil', target: 'oil', piece, sim }));
    sim.bar.surfaceK.fill(340);
    sim.bar.coreK.fill(340);
    sim.phases.msLowK.fill(340);
    sim.phases.austenite.fill(0.01);
    sim.phases.martensite.fill(0.79);
    sim.tick += 1;
    const out = rig.roam.step(rig.frame({ location: 'oil', target: 'oil', piece, sim })).effects;
    expect(out).toContainEqual({ type: 'status', patch: { finished: true, decorativeGrip: false } });
    return { ...rig, piece, sim };
  }

  it('a finish taken off with F stays off: the watch that finished it is done (review 3b)', () => {
    const { roam, frame, piece, sim } = quenchedToFinish();
    const finished = { ...piece, status: { worked: true, finished: true, decorativeGrip: false } };
    expect(roam.step(frame({ location: 'oil', target: 'oil', piece: finished, sim, press: 'KeyE' })).effects)
      .toContainEqual({ type: 'move', to: 'held' });
    // At the anvil, F took the finish off; back in hand and then on the rack, cold.
    const unfinished = { ...piece, status: { worked: true, finished: false, decorativeGrip: false } };
    sim.tick += 1;
    expect(roam.step(frame({ location: 'held', target: null, piece: unfinished, sim })).effects).toEqual([]);
    sim.tick += 1;
    expect(roam.step(frame({ location: 'rack', target: null, piece: unfinished, sim })).effects).toEqual([]);
  });

  it('back from the anvil, a watch carried in hand is over; a look with I is not (review 3b)', () => {
    for (const from of ['anvil', 'inspect'] as const) {
      const { roam, frame } = roamRig();
      const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: true } };
      const sim = hotBar('highCarbon', 1100);
      roam.step(frame({ location: 'oil', target: 'oil', piece, sim }));
      roam.step(frame({ location: 'oil', target: 'oil', piece, sim, press: 'KeyE' }));
      roam.step(frame({ location: 'held', target: null, piece, sim }));
      roam.enter(frame({ location: 'held', target: null, piece, sim }), from);
      sim.bar.surfaceK.fill(340);
      sim.bar.coreK.fill(340);
      sim.phases.msLowK.fill(310);
      sim.phases.austenite.fill(0.01);
      sim.phases.martensite.fill(0.89);
      sim.tick += 1;
      const effects = roam.step(frame({ location: 'held', target: null, piece, sim })).effects;
      expect(effects.some((e) => e.type === 'status')).toBe(from === 'inspect');
    }
  });

  it('dipped again after G, the watch reads the stations under the bath now, not those of the first dip (review 3b)', () => {
    const { roam, frame } = roamRig();
    const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: true } };
    const byTip = { ...piece, grip: { ...TANG_GRIP, end: 'tip' as const } };
    const under = (p: Workpiece) => {
      const { from01, to01 } = placementFor('tub', 0, p.grip, STOCK.lengthM);
      return stationSpan(p.shape.ds, from01, to01);
    };
    const first = under(piece), second = under(byTip);
    // Held by the tang the tip end goes in (stations 14-47 of stock); held by the tip, the tang end (0-33).
    expect(second.first).toBeLessThan(first.first);
    const sim = hotBar('highCarbon', 1100);
    roam.step(frame({ location: 'tub', target: 'tub', piece, sim }));
    roam.step(frame({ location: 'tub', target: 'tub', piece, sim, press: 'KeyE' }));
    roam.step(frame({ location: 'held', target: null, piece, sim }));
    // What was in the water has hardened; the tang end above it is still glowing. G, and back into the tub: with the
    // first dip's stations the watch would read it settled and say "Hard".
    for (let i = first.first; i <= first.last; i++) {
      sim.bar.surfaceK[i] = 300;
      sim.phases.msLowK[i] = 300;
      sim.phases.austenite[i] = 0.01;
      sim.phases.martensite[i] = 0.9;
    }
    sim.tick += 1;
    const again = remarks(roam.step(frame({ location: 'tub', target: 'tub', piece: byTip, sim })).effects);
    expect(again).toEqual([expect.stringMatching(/still too hot to be hard/)]);
  });

  it('back in the fire before its verdict, the watch in hand ends (round 3)', () => {
    const { roam, frame } = roamRig();
    const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: true } };
    const sim = hotBar('highCarbon', 1100);
    roam.step(frame({ location: 'oil', target: 'oil', piece, sim }));
    roam.step(frame({ location: 'oil', target: 'oil', piece, sim, press: 'KeyE' }));
    roam.step(frame({ location: 'hearth', target: null, piece, sim }));
    sim.bar.surfaceK.fill(340);
    sim.phases.austenite.fill(0);
    sim.phases.martensite.fill(0.9);
    sim.tick += 1;
    expect(roam.step(frame({ location: 'held', target: null, piece, sim })).effects).toEqual([]);
  });
});

describe('the HUD heat strip', () => {
  /** Just enough DOM for `createHud`: nodes with children, class names and a canvas that records fills. */
  function fakeDom() {
    const fills: { style: string; x: number; w: number }[] = [];
    class Node {
      className = '';
      textContent = '';
      hidden = false;
      width = 0;
      height = 0;
      dataset: Record<string, string> = {};
      style: Record<string, string> = {};
      children: Node[] = [];
      constructor(readonly tag: string, readonly ownerDocument: unknown) {}
      get classList() { return { toggle() {}, remove() {}, add() {} }; }
      append(...nodes: Node[]) { this.children.push(...nodes); }
      replaceChildren(...nodes: Node[]) { this.children = nodes; }
      setAttribute() {}
      addEventListener() {}
      getContext() {
        const ctx: Record<string, unknown> = { fillStyle: '' };
        return new Proxy(ctx, {
          get: (t, k) => (k === 'fillRect' ? (x: number, _y: number, w: number) => fills.push({ style: String(t.fillStyle), x, w }) : k in t ? t[k as string] : () => {}),
          set: (t, k, v) => ((t[k as string] = v), true),
        });
      }
      find(pred: (n: Node) => boolean): Node | undefined {
        if (pred(this)) return this;
        for (const c of this.children) {
          const hit = c.find(pred);
          if (hit) return hit;
        }
        return undefined;
      }
    }
    const doc = { createElement: (tag: string) => new Node(tag, doc), createElementNS: (_: string, tag: string) => new Node(tag, doc) };
    const root = new Node('div', doc);
    return { root, fills, hud: createHud(root as unknown as HTMLElement) };
  }

  it('draws the strip in the anvil\'s colours with a mark where the coals end, under the label, in .ev-heat', () => {
    const { root, fills, hud } = fakeDom();
    const panel = root.find((n) => n.className === 'ev-heat')!;
    expect(panel.hidden).toBe(true);
    const strip = Float32Array.from({ length: N }, (_, i) => 700 + 20 * i);
    hud.setHeat({ strip, inFire01: 0.65, label: 'orange · tip 1010 °C · middle 640 °C' });
    expect(panel.hidden).toBe(false);
    expect(root.find((n) => n.className === 'ev-heat-label')!.textContent).toBe('orange · tip 1010 °C · middle 640 °C');
    expect(fills.slice(0, N).map((f) => f.style)).toEqual([...strip].map(heatColour));
    expect(fills.some((f) => f.w === 2 && Math.abs(f.x - (coalsEdgePx(0.65) - 1)) < 1e-9)).toBe(true);
    hud.setHeat(null);
    expect(panel.hidden).toBe(true);
  });

  it('puts the coals at the free end of the strip', () => {
    expect(coalsEdgePx(1)).toBe(0);
    expect(coalsEdgePx(0)).toBe(HEAT_W);
    expect(coalsEdgePx(0.65)).toBeCloseTo(0.35 * HEAT_W, 9);
  });
});
