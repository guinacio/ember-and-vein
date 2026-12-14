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
import { DIP_MIN_M, dipFull, dipUnderM, fullDipM, restingHands, slideInDip } from '../src/game/hands';
import { dipHint, dipRemark } from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { SimEngine } from '../src/sim/simCore';
import { createSmithy } from '../src/world';
import { OIL_POT } from '../src/world/layout';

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
    expect(fullDipM('water', L, 0.05)).toBeCloseTo(L - 0.09 - 0.05, 12);
  });

  it('the hand: each dip starts full; deeper and shallower within reach; back at full it is a full dip again', () => {
    const lifted = slideInDip(restingHands, -0.18, 'water', L);
    expect(lifted.quenchDepthM).toBeCloseTo(0.03, 12);
    expect(slideInDip(lifted, -1, 'water', L).quenchDepthM).toBe(DIP_MIN_M);
    expect(slideInDip(lifted, 1, 'water', L).quenchDepthM).toBeNull();
    expect(dipFull(lifted).quenchDepthM).toBeNull();
    expect(dipFull(restingHands)).toBe(restingHands);
  });

  it('says how much is under, or why it did not move, and the prompt names the wheel and the depth', () => {
    expect(dipRemark(-0.01, -0.01, 0.2)).toBe('Lifted: 20 cm under.');
    expect(dipRemark(0.01, 0.01, 0.04)).toBe('Deeper: 4 cm under.');
    expect(dipRemark(0.01, 0, 0.21)).toBe('That is as deep as the tongs allow: 21 cm under.');
    expect(dipRemark(-0.01, 0, 0.01)).toBe('That is as shallow as it goes: 1 cm under.');
    expect(dipRemark(0, 0, 0.21)).toBeNull();
    expect(dipHint(0.03, true, true)).toBe('Wheel up — deeper, down — lift it   ·   3 cm under');
    expect(dipHint(0.21, false, true)).toBe('Wheel down — lift it   ·   21 cm under');
    expect(dipHint(0.01, true, false)).toBe('Wheel up — deeper   ·   1 cm under');
  });
});

/** The roam controller with stand-ins for the world, the rig and the input. */
function roamRig() {
  const hands = createHands();
  const roam = createRoam({
    world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
    player: { x: 0, z: 0, yaw: 0, pitch: 0 }, billet: { place() {} }, hands, findTarget: () => null,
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
  return { hands, roam, frame };
}

const remarks = (effects: StationEffect[]) => effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));

describe('the wheel at the tub and the oil pot', () => {
  it('lifts the tip a centimetre a notch, says so, names the depth in the prompt, and each dip starts full', () => {
    const { hands, roam, frame } = roamRig();
    roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE' }));
    expect(hands.state.quenchDepthM ?? null).toBeNull();
    expect(remarks(roam.step(frame({ location: 'tub', target: 'tub', wheel: 18 })).effects)).toEqual(['Lifted: 3 cm under.']);
    expect(hands.state.quenchDepthM).toBeCloseTo(0.03, 6);
    expect(roam.hud(frame({ location: 'tub', target: 'tub' })).prompt)
      .toBe('E — take the bar in the tongs   ·   Wheel up — deeper, down — lift it   ·   3 cm under');
    // Out and back in: a full dip again.
    roam.step(frame({ location: 'tub', target: 'tub', press: 'KeyE' }));
    roam.step(frame({ location: 'held', target: 'oil', press: 'KeyE' }));
    expect(hands.state.quenchDepthM ?? null).toBeNull();
  });

  it('the watch reads the stations under the depth: the heat tail follows it', () => {
    const { roam, frame } = roamRig();
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: forge.summarize(forge.createStock(STOCK)), carbonPct: STEELS.mild.carbonPct });
    // The body glowing, the last 3.75 cm (six stations of 48) already black.
    sim.bar.surfaceK.fill(1100);
    for (let i = N - 6; i < N; i++) sim.bar.surfaceK[i] = 373.15;
    roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE', sim }));
    expect(roam.hud(frame({ location: 'tub', target: 'tub', sim })).prompt).toMatch(/hottest 830 °C$/);
    roam.step(frame({ location: 'tub', target: 'tub', wheel: 18, sim }));
    expect(roam.hud(frame({ location: 'tub', target: 'tub', sim })).prompt).toMatch(/hottest 100 °C$/);
  });

  it('a piece laid in flat goes in whole: the wheel does nothing and the prompt names no depth', () => {
    const { hands, roam, frame } = roamRig();
    const move = roam.step(frame({ location: 'held', target: 'tub', press: 'KeyE', shift: true })).effects;
    expect(move).toContainEqual({ type: 'move', to: 'tub', plunge: 'flat' });
    expect(remarks(roam.step(frame({ location: 'tub', target: 'tub', wheel: 5 })).effects)).toEqual([]);
    expect(hands.state.quenchDepthM ?? null).toBeNull();
    expect(roam.hud(frame({ location: 'tub', target: 'tub' })).prompt).not.toMatch(/under|Wheel/);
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
    const lift = fullDipM('oil', L) - 0.03;
    rig.place('oil', new PerspectiveCamera(), 0, false, null, false, { quenchLiftM: lift });
    rig.mesh.updateWorldMatrix(true, false);
    const at = (s: number) => rig.mesh.localToWorld(new Vector3(s, 0, 0));
    expect(Math.abs(at(L - 0.03).y - OIL_POT.surfaceY)).toBeLessThan(0.01);
    expect(at(L).y).toBeLessThan(OIL_POT.surfaceY);
    expect(at(L - 0.06).y).toBeGreaterThan(OIL_POT.surfaceY);
  });
});
