/** Bends (docs/04 §8.3) and claim 9 of docs/04 §9. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeResult } from '../src/contracts/billet';
import { BILLET } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { isBent, spineOf } from '../src/contracts/spine';
import { hornRadiusAt, pointOnBar, solveContact, strikeRest } from '../src/game/contact';
import { CRACK_SEEN } from '../src/game/breaking';
import { HORN_HOME } from '../src/game/pose';
import { heldBar, heldPoint, metalAtReach, turnOf } from '../src/game/spine';
import { blowOn } from '../src/game/stations/anvil';
import { ANVIL_GEOMETRY as ANVIL } from '../src/world/layout';

const N = BILLET.stations;
const HOT = 1350, COLD = 293;
const heat = (tempK: number): BilletMaterialState =>
  ({ surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N) });
const strap = () => forge.createStock({ lengthM: 0.3, widthM: 0.03, thicknessM: 0.008 });
const bar = () => forge.createStock({ lengthM: 0.3, widthM: 0.024, thicknessM: 0.024 });

/** One blow at the anvil as the rule strikes it, on the bar as it lies there. */
function blow(shape: BilletShape, grip: Grip, pose: BarPose, rollRad: number, atM: number, energyJ: number, tempK: number, more: Partial<StrikeInput> = {}): StrikeResult {
  const contact = solveContact(shape, grip, pose, rollRad, ANVIL);
  const swing = { aimM: atM, acrossM: 0, kind: 'face', yawRad: 0 } as const;
  const struck = blowOn({ shape, anvil: ANVIL, journey: true }, { grip, pose, rollRad }, contact, swing, energyJ);
  return forge.applyStrike(shape, heat(tempK), { ...struck, ...more }, 0.2);
}
/** The angle between the bar's two ends (rad). */
function turned(shape: BilletShape): number {
  const { m } = spineOf(shape);
  const e = (N - 1) * 9;
  return Math.acos(Math.min(1, m[0]! * m[e]! + m[1]! * m[e + 1]! + m[2]! * m[e + 2]!));
}
/** How far the middles of the slabs lie from the straight line through the bar's two ends (m). */
function crooked(shape: BilletShape): number {
  const { at } = spineOf(shape);
  const end = [0, 1, 2].map((a) => at[3 * N + a]!), long = Math.hypot(...end);
  let most = 0;
  for (let i = 0; i < N; i++) {
    const p = [0, 1, 2].map((a) => (at[3 * i + a]! + at[3 * i + 3 + a]!) / 2 );
    const along = p.reduce((s, x, a) => s + x * end[a]!, 0) / long;
    most = Math.max(most, Math.sqrt(Math.max(0, p.reduce((s, x) => s + x * x, 0) - along * along)));
  }
  // What a set-down shifted counts as crooked too.
  return most + shape.offset.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
}
const TANG: Grip = { end: 'tang', fromEndM: 0 }, TIP: Grip = { end: 'tip', fromEndM: 0 };
/** 8 cm of a 30 cm bar over the heel of the anvil. */
const OVER: BarPose = { x: ANVIL.face.x1 - 0.22, z: 0, tiltRad: 0 };

it('how far a bar turns is its largest turn, up and down or to the side; the two bends of a crank do not cancel', () => {
  const shape = bar();
  expect(turnOf(shape)).toBe(0);
  shape.bend = new Float32Array(2 * N);
  shape.bend[2 * 20] = 0.5;
  shape.bend[2 * 21] = 0.7;
  shape.bend[2 * 30 + 1] = -0.3;
  expect(turnOf(shape)).toBeCloseTo(1.2, 6);
  shape.bend[2 * 40] = -1.2;
  expect(turnOf(shape)).toBeCloseTo(1.2, 6);
  shape.bend[2 * 41 + 1] = -1.1;
  expect(turnOf(shape)).toBeCloseTo(1.4, 6);
});

describe('a bend over the edge', () => {
  it.each([['tang', TANG, 0.285], ['tip', TIP, 0.015]] as const)('held by the %s, hot metal past the edge turns down at the edge', (_name, grip, atM) => {
    const shape = strap();
    const before = forge.volumeM3(shape);
    for (let k = 0; k < 8; k++) blow(shape, grip, OVER, 0, atM, 60, HOT);
    expect(turned(shape)).toBeGreaterThan(1);
    // Down, whichever end is held, and within two fingers of the edge.
    const held = heldBar(shape, grip, 0);
    const free = heldPoint(held, shape, grip.end === 'tang' ? N - 1 : 0, 0.5, 0, 0);
    expect(free[1]).toBeLessThan(-0.04);
    const bentAt = Array.from({ length: N }, (_, i) => i).filter((i) => Math.abs(shape.bend![2 * i]!) > 0.02)
      .map((i) => { const m = shape.ds.subarray(0, i).reduce((a, b) => a + b, 0); return grip.end === 'tang' ? m : 0.3 - m; });
    expect(Math.min(...bentAt)).toBeGreaterThan(0.205);
    expect(Math.max(...bentAt)).toBeLessThan(0.255);
    expect(Math.abs(forge.volumeM3(shape) / before - 1)).toBeLessThan(1e-6);
  });

  it('cold square stock only springs, and says so by staying straight', () => {
    const shape = bar();
    for (let k = 0; k < 10; k++) blow(shape, TANG, OVER, 0, 0.285, 90, COLD);
    expect(isBent(shape)).toBe(false);
  });

  it('it never goes much past square: a part that hangs down takes no blow from above', () => {
    const shape = strap();
    for (let k = 0; k < 40; k++) blow(shape, TANG, OVER, 0, 0.285, 90, HOT);
    expect(turned(shape)).toBeGreaterThan(1.2);
    expect(turned(shape)).toBeLessThan(1.75);
  });

  it('without the flag the same blow bends nothing, to the last bit', () => {
    const a = strap(), b = strap();
    blow(a, TANG, OVER, 0, 0.285, 60, HOT, { bends: false });
    blow(b, TANG, OVER, 0, 0.285, 60, HOT, { bends: undefined });
    expect(a).toEqual(b);
    expect(a.bend).toBeUndefined();
    expect(Array.from(a.section)).toEqual(Array.from(strap().section));
  });
});

it('round the horn, the bend takes the horn\'s curve and not the edge\'s corner', () => {
  const horn = strap(), edge = strap();
  const across: BarPose = { ...HORN_HOME, z: 0.2 };
  for (let k = 0; k < 14; k++) {
    blow(horn, TANG, across, 0, 0.27, 60, HOT);
    blow(edge, TANG, OVER, 0, 0.285, 60, HOT);
  }
  const sharpest = (shape: BilletShape) => Math.max(...Array.from(shape.ds, (ds, i) => Math.abs(shape.bend![2 * i]!) / ds));
  expect(turned(horn)).toBeGreaterThan(0.7);
  // No tighter than the horn there; the edge gives a corner.
  expect(1 / sharpest(horn)).toBeGreaterThan(hornRadiusAt(ANVIL, across.x)!);
  expect(1 / sharpest(edge)).toBeLessThan(0.015);
});

describe('claim 9 of docs/04 §9', () => {
  it('a bar bent and straightened comes back to within 1 mm, and its volume changes by less than 0.1 %', () => {
    const shape = strap();
    const before = forge.volumeM3(shape);
    for (let k = 0; k < 6; k++) blow(shape, TANG, OVER, 0, 0.285, 60, HOT);
    expect(turned(shape)).toBeGreaterThan(0.8);
    expect(crooked(shape)).toBeGreaterThan(0.01);
    // Turned over on the face, the bend stands up as a hump or a raised end: it is struck where it stands highest.
    const FLAT: BarPose = { x: -0.14, z: 0, tiltRad: 0 };
    let blows = 0;
    for (; blows < 40 && crooked(shape) > 0.0008; blows++) {
      const contact = solveContact(shape, TANG, FLAT, Math.PI, ANVIL);
      let worst = -1;
      for (let i = 0; i < N; i++) if (Number.isFinite(contact.clearanceM[i]!) && (worst < 0 || contact.clearanceM[i]! > contact.clearanceM[worst]!)) worst = i;
      blow(shape, TANG, FLAT, Math.PI, shape.ds.subarray(0, worst).reduce((a, b) => a + b, 0) + shape.ds[worst]! / 2, 25, HOT);
    }
    expect(crooked(shape)).toBeLessThan(0.001);
    expect(Math.abs(forge.volumeM3(shape) / before - 1)).toBeLessThan(0.001);
  });
});

it('an edge spread on one side curls the blade away from it, and one struck in the middle stays straight', () => {
  const struck = (acrossM: number, grip: Grip = TANG) => {
    const shape = strap();
    for (const atM of [0.12, 0.15, 0.18, 0.21]) blow(shape, grip, { x: -0.15, z: 0, tiltRad: 0 }, 0, atM, 60, HOT, { die: { yawRad: 0, acrossM } });
    return shape;
  };
  expect(isBent(struck(0))).toBe(false);
  // The near edge (toward the smith) is longer: the free end swings away from the smith.
  for (const grip of [TANG, TIP]) {
    const shape = struck(0.013, grip);
    const free = heldPoint(heldBar(shape, grip, 0), shape, grip.end === 'tang' ? N - 1 : 0, 0.5, 0, 0);
    expect(free[2]).toBeLessThan(-0.001);
  }
});

it('slag shows on the outside of a bend, and clean iron does not crack there', () => {
  const crack = (slag: number) => {
    const shape = strap();
    let most = 0;
    for (let k = 0; k < 6; k++) {
      const contact = solveContact(shape, TANG, OVER, 0, ANVIL);
      const out = forge.applyStrike(shape, { ...heat(1200), composition: { c: 0.05, s: 0.01, p: 0.02, slag } },
        { atM: 0.285, rollRad: 0, energyJ: 60, hammer: 'face', rest: strikeRest(contact, TANG), bends: true }, 0.05);
      most += Math.max(...out.damage!);
    }
    return most;
  };
  expect(crack(1)).toBeLessThan(0.3);
  expect(crack(8)).toBeGreaterThan(5 * crack(1));
  expect(crack(8)).toBeGreaterThan(CRACK_SEEN);
});

describe('where a bent bar is', () => {
  it('a bar with a bend of nothing rests where a straight one does, laid along the anvil', () => {
    const straight = bar(), zero = bar();
    zero.bend = new Float32Array(N * 2);
    zero.bend[40] = 1e-12;
    for (const grip of [TANG, TIP]) for (const roll of [0, Math.PI / 2, 0.3]) {
      const a = solveContact(straight, grip, { x: -0.2, z: 0.01, tiltRad: 0.02 }, roll, ANVIL);
      const b = solveContact(zero, grip, { x: -0.2, z: 0.01, tiltRad: 0.02 }, roll, ANVIL);
      expect(b.heldY).toBeCloseTo(a.heldY, 3);
      const p = pointOnBar(straight, grip, { x: 0, z: 0, tiltRad: 0 }, roll, 0, 0.1, 0.002)!, q = pointOnBar(zero, grip, { x: 0, z: 0, tiltRad: 0 }, roll, 0, 0.1, 0.002)!;
      for (const axis of ['x', 'y', 'z'] as const) expect(q[axis]).toBeCloseTo(p[axis], 6);
    }
  });

  it('no point of a bent bar lies inside the anvil', () => {
    const shape = strap();
    for (let k = 0; k < 8; k++) blow(shape, TANG, OVER, 0, 0.285, 60, HOT);
    for (const roll of [0, Math.PI / 2, Math.PI]) {
      const contact = solveContact(shape, TANG, { x: -0.1, z: 0, tiltRad: 0 }, roll, ANVIL);
      expect(contact.floating).toBe(false);
      expect(Math.min(...contact.clearanceM)).toBeGreaterThanOrEqual(0);
    }
  });

  it('a hook reaches less far into the fire than its metal is long', () => {
    const shape = strap();
    for (let k = 0; k < 8; k++) blow(shape, TANG, OVER, 0, 0.285, 60, HOT);
    expect(metalAtReach(shape, TANG, 0.1)).toBeCloseTo(0.1, 6);
    expect(metalAtReach(shape, TANG, 0.29)).toBeCloseTo(0.3, 3);
  });

  it('the mesh of a bent bar holds as much as the bar', () => {
    const shape = strap();
    for (let k = 0; k < 8; k++) blow(shape, TANG, OVER, 0, 0.285, 60, HOT);
    const mesh = forge.createMeshBuffers();
    forge.writeMesh(shape, mesh);
    let six = 0;
    const p = mesh.positions;
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => mesh.indices[t + k]! * 3) as [number, number, number];
      six += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
    }
    expect(Math.abs(Math.abs(six / 6) / forge.volumeM3(shape) - 1)).toBeLessThan(0.01);
  });
});
