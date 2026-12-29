/**
 * docs/18 Q1: the tub and the oil pot took the whole bar past the tongs, so a chisel could not be hardened at its edge
 * alone. The wheel now sets how deep a tip-first dip goes, as it sets the depth in the hearth.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { BILLET, OIL_REACH_M, STEELS, STOCK } from '../src/contracts/constants';
import type { StationEffect } from '../src/contracts/station';
import type { SmithyWorld } from '../src/contracts/world';
import type { Workpiece } from '../src/contracts/workpiece';
import { createBilletRig } from '../src/core/billetRig';
import { createHands } from '../src/core/stations/hands';
import { createRoam } from '../src/core/stations/roam';
import type { StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { DIP_MIN_M, dipFull, dipLiftM, dipUnderM, TIP_DIP_M, flatLayM, fullDipM, restingHands, slideInDip, toggleDip } from '../src/game/hands';
import { bathHints, dipRemark, type Dip } from '../src/game/quench';
import { NOTHING_LEARNT, told } from '../src/game/lessons';
import { placementFor } from '../src/game/session';
import { SimEngine } from '../src/sim/simCore';
import { createSmithy } from '../src/world';
import { OIL_POT, TUB } from '../src/world/layout';

const N = BILLET.stations;
const L = STOCK.lengthM;

describe('the dip depth in the placement', () => {
  it('a 3 cm tip-first dip puts only the last 3 cm under; a full dip is as it was', () => {
    for (const location of ['tub', 'oil'] as const) {
      const dip = placementFor(location, 0, TANG_GRIP, L, 0, 'edge', undefined, 0.03);
      expect(dip.from01).toBeCloseTo(1 - 0.03 / L, 12);
      expect(dip.to01).toBe(1);
      expect(placementFor(location, 0, TANG_GRIP, L, 0, 'edge', undefined, null)).toEqual(placementFor(location, 0, TANG_GRIP, L));
    }
    // Held by the tip, the tang end goes in.
    const tip = placementFor('tub', 0, { end: 'tip', fromEndM: 0 }, L, 0, 'edge', undefined, 0.03);
    expect(tip.from01).toBe(0);
    expect(tip.to01).toBeCloseTo(0.03 / L, 12);
  });

  it('a flat lay ignores the depth, and the depth never goes past a full dip or under 1 cm', () => {
    expect(placementFor('tub', 0, TANG_GRIP, L, 0, 'flat', undefined, 0.03)).toEqual(placementFor('tub', 0, TANG_GRIP, L, 0, 'flat'));
    expect(dipUnderM(5, 'water', L)).toBeCloseTo(L - 0.09, 12);
    expect(dipUnderM(5, 'oil', 2 * L)).toBe(OIL_REACH_M);
    expect(dipUnderM(0, 'water', L)).toBe(DIP_MIN_M);
    expect(fullDipM('water', L, 0.05)).toBeCloseTo(0.7 * (L - 0.05), 12);
  });

  it('the hand: deeper and shallower within reach; back at full it is a full dip again', () => {
    const lifted = slideInDip(restingHands, -0.18, 'water', L);
    expect(lifted.quenchDepthM).toBeCloseTo(0.03, 12);
    expect(slideInDip(lifted, -1, 'water', L).quenchDepthM).toBe(DIP_MIN_M);
    expect(slideInDip(lifted, 1, 'water', L).quenchDepthM).toBeNull();
    expect(dipFull(lifted).quenchDepthM).toBeNull();
    expect(dipFull(restingHands)).toBe(restingHands);
  });

  it('says how much is under, or why it did not move, and the prompt gives the depth and teaches Q, then the wheel', () => {
    expect(dipRemark(-0.01, -0.01, 0.2)).toBe('Lifted: 20 cm under.');
    expect(dipRemark(0.01, 0.01, 0.04)).toBe('Deeper: 4 cm under.');
    expect(dipRemark(0.01, 0, 0.21)).toBe('That is as deep as the tongs allow: 21 cm under.');
    expect(dipRemark(-0.01, 0, 0.01)).toBe('That is as shallow as it goes: 1 cm under.');
    expect(dipRemark(0, 0, 0.21)).toBeNull();
    const at = (dip: Dip, uses = {}) => told(bathHints('E — lift it out', dip, null), { ...NOTHING_LEARNT, uses });
    const tip: Dip = { underM: 0.03, canDeeper: true, canLift: true, inBath: true };
    expect(at(tip)).toBe('E — lift it out   ·   3 cm under   ·   Q — all of it   ·   K — every key');
    expect(at({ ...tip, inBath: false })).toBe('E — lift it out   ·   3 cm under when it goes in   ·   Q — all of it   ·   K — every key');
    // Whole, there is no depth to tell. Q known, the wheel has its turn.
    const whole: Dip = { underM: 0.21, canDeeper: false, canLift: true, inBath: true };
    expect(at(whole)).toBe('E — lift it out   ·   Q — only the tip (3 cm)   ·   K — every key');
    expect(at(whole, { dipTip: 1 })).toBe('E — lift it out   ·   Wheel — how deep it goes   ·   K — every key');
  });
});

/** The roam controller with stand-ins for the world, the rig and the input. */
function roamRig() {
  const hands = createHands(), lies = { plunge: 'edge' as 'edge' | 'flat' };
  const roam = createRoam({
    world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
    player: { x: 0, z: 0, yaw: 0, pitch: 0 }, billet: { place() {} }, hands, findTarget: () => null, plunge: () => lies.plunge,
  });
  const frame = (f: { location: StationFrame['location']; target: StationFrame['target']; piece?: Workpiece;
    sim?: SimEngine | null; press?: string; shift?: boolean; wheel?: number }): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active: true, camera: {} as never, lit: true,
    location: f.location, target: f.target, piece: f.piece ?? newPiece(), snapshot: f.sim?.snapshot() ?? null,
    input: {
      look: () => ({ dx: 0, dy: 0 }), pressed: (code: string) => code === f.press,
      held: (code: string) => f.shift === true && code === 'ShiftLeft',
      leftHeld: () => false, leftPressed: () => false, wheelDelta: () => f.wheel ?? 0,
    } as never,
  });
  return { hands, lies, roam, frame };
}

const remarks = (effects: StationEffect[]) => effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));

describe('the wheel at the tub and the oil pot', () => {
  it('lifts the tip a centimetre a notch, says so, names the depth in the prompt, and the next dip starts there (round 6 F1)', () => {
    const { hands, roam, frame } = roamRig();
    roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE' }));
    expect(hands.state.quenchDepthM ?? null).toBeNull();
    expect(remarks(roam.step(frame({ location: 'tub', target: 'tub', wheel: 18 })).effects)).toEqual(['Lifted: 3 cm under.']);
    expect(hands.state.quenchDepthM).toBeCloseTo(0.03, 6);
    expect(told(roam.hud(frame({ location: 'tub', target: 'tub' })).prompt, NOTHING_LEARNT))
      .toBe('E — take the bar in the tongs   ·   3 cm under   ·   Q — all of it   ·   K — every key');
    // Out and into the other bath: the hand still holds it there. It was a full dip every time, 22 notches from the edge.
    roam.step(frame({ location: 'tub', target: 'tub', press: 'KeyE' }));
    roam.step(frame({ location: 'held', target: 'oil', press: 'KeyE' }));
    expect(hands.state.quenchDepthM).toBeCloseTo(0.03, 6);
  });

  it('the watch reads the stations under the depth: the heat tail follows it', () => {
    const { roam, frame } = roamRig();
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: forge.summarize(forge.createStock(STOCK)), carbonPct: STEELS.mild.carbonPct });
    // The body glowing, the last 3.75 cm (six stations of 48) already black.
    sim.bar.surfaceK.fill(1100);
    for (let i = N - 6; i < N; i++) sim.bar.surfaceK[i] = 373.15;
    roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE', sim }));
    expect(told(roam.hud(frame({ location: 'tub', target: 'tub', sim })).prompt, NOTHING_LEARNT)).toContain('hottest 830 °C');
    roam.step(frame({ location: 'tub', target: 'tub', wheel: 18, sim }));
    expect(told(roam.hud(frame({ location: 'tub', target: 'tub', sim })).prompt, NOTHING_LEARNT)).toContain('hottest 100 °C');
  });

  it('a piece laid in flat goes in whole: the wheel does nothing and the prompt names no depth', () => {
    const { hands, lies, roam, frame } = roamRig();
    const move = roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE', shift: true })).effects;
    expect(move).toContainEqual({ type: 'move', to: 'tub', plunge: 'flat' });
    // As the store keeps it from that move on.
    lies.plunge = 'flat';
    expect(remarks(roam.step(frame({ location: 'tub', target: 'tub', wheel: 5 })).effects)).toEqual([]);
    expect(hands.state.quenchDepthM ?? null).toBeNull();
    expect(told(roam.hud(frame({ location: 'tub', target: 'tub' })).prompt, NOTHING_LEARNT)).toBe('E — take the bar in the tongs');
  });
});

/** A cold chisel: 20 mm square stock with its last 6 cm drawn to a wedge, 20 × 4 mm at the tip (the Q1 probe). */
function chisel(lengthM: number) {
  const ds = new Float32Array(N).fill(lengthM / N), area = new Float32Array(N), perimeter = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * lengthM;
    const t = x < lengthM - 0.06 ? 0.02 : 0.02 - (0.016 * (x - (lengthM - 0.06))) / 0.06;
    area[i] = 0.02 * t;
    perimeter[i] = 2 * (0.02 + t);
  }
  return { ds, area, perimeter };
}

describe('a chisel hardened at the edge only (through the sim core)', () => {
  it('a 3 cm dip hardens the edge and leaves the body unhardened', () => {
    const lengthM = 0.36;
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: chisel(lengthM), carbonPct: STEELS.highCarbon.carbonPct });
    sim.bar.surfaceK.fill(1100); sim.bar.coreK.fill(1100); sim.phases.austenite.fill(1); sim.phases.peakAustenite.fill(1);
    sim.handle({ type: 'placement', placement: placementFor('tub', 0, TANG_GRIP, lengthM, 0, 'edge', undefined, 0.03) });
    for (let t = 0; t < 10; t += 0.05) sim.step();
    const dipped = sim.snapshot();
    expect(dipped.hardnessHRC[N - 1]!).toBeGreaterThanOrEqual(60);
    // Out into the air: the body cools slowly and turns soft.
    sim.handle({ type: 'placement', placement: placementFor('held', 0, TANG_GRIP, lengthM) });
    for (let t = 0; t < 600; t += 0.05) sim.step();
    const after = sim.snapshot();
    const at18 = Math.floor((0.18 / lengthM) * N);
    expect(after.hardnessHRC[at18]!).toBeLessThanOrEqual(30);
    // Martensite only in the dipped end: no station more than 5 cm from the tip has hardened.
    for (let i = 0; i < N; i++) {
      const fromTipM = lengthM - ((i + 0.5) / N) * lengthM;
      if (fromTipM > 0.05) expect(after.phases.martensite[i]!, `station ${i}, ${(fromTipM * 100).toFixed(1)} cm from the tip`).toBeLessThan(0.5);
    }
    expect(after.phases.martensite[N - 1]!).toBeGreaterThanOrEqual(0.5);
  });

  it('a full dip, as before, hardens the body too', () => {
    const lengthM = 0.36;
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: chisel(lengthM), carbonPct: STEELS.highCarbon.carbonPct });
    sim.bar.surfaceK.fill(1100); sim.bar.coreK.fill(1100); sim.phases.austenite.fill(1); sim.phases.peakAustenite.fill(1);
    sim.handle({ type: 'placement', placement: placementFor('tub', 0, TANG_GRIP, lengthM) });
    for (let t = 0; t < 60; t += 0.05) sim.step();
    expect(sim.snapshot().hardnessHRC[Math.floor((0.18 / lengthM) * N)]!).toBeGreaterThan(60);
  });
});

describe('the rig holds a shallow dip up out of the bath', () => {
  let world: SmithyWorld;
  beforeAll(() => {
    world = createSmithy();
  }, 60_000);

  it('a 3 cm dip in the oil meets the surface 3 cm from the tip', () => {
    const store = createWorkpieceStore();
    const rig = createBilletRig({ ...world, scene: new Scene(), tongs: new Group(), patternTrim: world.patternTrim.clone(), reflectBar: () => {} }, store);
    const lift = dipLiftM(0.03, 'oil', L);
    rig.place('oil', new PerspectiveCamera(), 0, false, null, false, { quenchLiftM: lift });
    rig.mesh.updateWorldMatrix(true, false);
    const at = (s: number) => rig.mesh.localToWorld(new Vector3(s, 0, 0));
    expect(Math.abs(at(L - 0.03).y - OIL_POT.surfaceY)).toBeLessThan(0.01);
    expect(at(L).y).toBeLessThan(OIL_POT.surfaceY);
    expect(at(L - 0.06).y).toBeGreaterThan(OIL_POT.surfaceY);
  });
});

describe('round 6: the dip is one key from the tip alone, and goes by the piece', () => {
  it('F1: Q before the bar goes in, or in the bath, dips the tip alone, and Q again all of it', () => {
    const { hands, roam, frame } = roamRig();
    expect(told(roam.hud(frame({ location: 'held', target: 'tub' })).prompt, NOTHING_LEARNT)).toBe('E — plunge it in the tub   ·   Q — only the tip (3 cm)   ·   K — every key');
    roam.step(frame({ location: 'held', target: 'tub', press: 'KeyQ' }));
    expect(hands.state.quenchDepthM).toBe(TIP_DIP_M);
    expect(told(roam.hud(frame({ location: 'held', target: 'tub' })).prompt, NOTHING_LEARNT)).toBe('E — plunge it in the tub   ·   3 cm under when it goes in   ·   Q — all of it   ·   K — every key');
    // It goes in at the edge from the first frame: the body never touches the water.
    roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE' }));
    expect(placementFor('tub', 0, TANG_GRIP, L, 0, 'edge', undefined, hands.state.quenchDepthM).from01).toBeCloseTo(1 - 0.03 / L, 12);
    expect(remarks(roam.step(frame({ location: 'tub', target: 'tub', press: 'KeyQ' })).effects)).toEqual(['Deeper: 21 cm under.']);
    expect(remarks(roam.step(frame({ location: 'tub', target: 'tub', press: 'KeyQ' })).effects)).toEqual(['Lifted: 3 cm under.']);
    // Away from the baths Q and the wheel leave the depth alone.
    roam.step(frame({ location: 'held', target: 'rack', press: 'KeyQ', wheel: 3 }));
    expect(hands.state.quenchDepthM).toBe(TIP_DIP_M);
    // A new piece starts with a full dip.
    hands.reset();
    expect(hands.state.quenchDepthM ?? null).toBeNull();
  });

  it('F4: a bar laid in flat goes under whole, held part and all; in the oil as much as the pot takes', () => {
    for (const lengthM of [0.1, L, 0.5]) for (const fromEndM of [0, 0.04]) {
      expect(placementFor('tub', 0, { end: 'tang', fromEndM }, lengthM, 0, 'flat')).toMatchObject({ from01: 0, to01: 1, plunge: 'flat' });
    }
    expect(placementFor('oil', 0, TANG_GRIP, L, 0, 'flat')).toMatchObject({ from01: 0, to01: 1 });
    expect(placementFor('oil', 0, TANG_GRIP, 0.5, 0, 'flat').from01).toBeCloseTo(1 - OIL_REACH_M / 0.5, 12);
  });

  it('F5: a short piece goes under as far for its size as stock does, and stock and longer bars as before', () => {
    // A 10 cm chisel reached 1 cm into the water, a 9 cm one not at all.
    expect(fullDipM('water', 0.1)).toBeCloseTo(0.07, 12);
    expect(fullDipM('oil', 0.09)).toBeCloseTo(0.063, 12);
    expect(fullDipM('water', L)).toBeCloseTo(L - 0.09, 12);
    expect(fullDipM('water', 0.5)).toBeCloseTo(0.41, 12);
    // Nothing jumps as a bar grows, and Q still has an edge to go to on a short piece.
    for (let l = 0.06; l < 0.5; l += 0.01) expect(fullDipM('water', l + 0.01)).toBeGreaterThan(fullDipM('water', l));
    expect(toggleDip(restingHands, 'water', 0.1).quenchDepthM).toBe(TIP_DIP_M);
  });

  it('F4, F5: the drawn bar is under as far as the heat is: a short piece, and one laid flat', () => {
    const world = createSmithy();
    for (const [lengthM, underM] of [[0.1, fullDipM('water', 0.1)], [L, flatLayM('water', L)], [L, fullDipM('water', L)]] as const) {
      const store = createWorkpieceStore();
      store.load({ ...newPiece(), shape: forge.createStock({ ...STOCK, lengthM }) }, 'tub');
      const rig = createBilletRig({ ...world, scene: new Scene(), tongs: new Group(), patternTrim: world.patternTrim.clone(), reflectBar: () => {} }, store);
      rig.place('tub', new PerspectiveCamera(), 0, false, null, false, { quenchLiftM: dipLiftM(underM, 'water', lengthM) });
      rig.mesh.updateWorldMatrix(true, false);
      const meets = rig.mesh.localToWorld(new Vector3(lengthM - underM, 0, 0));
      expect(Math.abs(meets.y - TUB.waterY), `${lengthM} m, ${underM} m under`).toBeLessThan(0.01);
    }
  });
});
