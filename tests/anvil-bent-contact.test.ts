/** What a bent bar, or one laid across the anvil, rests on: the same heights as point by point, for far less work (docs/07 §11). */
import { describe, expect, it, vi } from 'vitest';
import type { BilletShape } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { patchAcross, restHeight, solveContact, surfaceAcross, surfaceAt } from '../src/game/contact';
import { REACH, resolvePose, strain } from '../src/game/pose';
import { heldBar, heldPoint } from '../src/game/spine';
import { ANVIL_GEOMETRY as ANVIL } from '../src/world/layout';

const N = BILLET.stations, R = BILLET.radial;
/** Lehmer's generator: the same poses on every machine. */
const dice = (seed: number) => {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
};
function bentBar(seed: number, most: number): BilletShape {
  const random = dice(seed), shape = forge.createStock(STOCK);
  shape.bend = new Float32Array(N * 2);
  for (let i = 18; i < 36; i++) {
    shape.bend[2 * i] = most * (random() - 0.7);
    shape.bend[2 * i + 1] = 0.3 * most * (random() - 0.5);
  }
  for (let i = 0; i < N; i++) shape.ds[i] = shape.ds[i]! * (0.7 + 0.6 * random());
  return shape;
}
/** The rule itself, with nothing skipped or kept: the lowest height at which no outline point is inside the anvil. */
function heightOf(shape: BilletShape, grip: Grip, pose: BarPose, rollRad: number): number {
  const bar = heldBar(shape, grip, rollRad), cos = Math.cos(pose.tiltRad), sin = Math.sin(pose.tiltRad);
  let need = -Infinity, plane = -Infinity;
  for (let i = 0; i < N; i++) for (let k = 0; k <= 4; k++) for (let j = 0; j < R; j++) {
    const n = (i * R + j) * 2;
    const [x, y, z] = heldPoint(bar, shape, i, k / 4, shape.section[n]! + shape.offset[2 * i]!, shape.section[n + 1]! + shape.offset[2 * i + 1]!) as [number, number, number];
    const along = x * cos + y * sin, rise = -x * sin + y * cos;
    const top = pose.across ? surfaceAt(ANVIL, pose.x + z, pose.z - along) : surfaceAt(ANVIL, pose.x + along, pose.z + z);
    plane = Math.max(plane, -rise);
    need = Math.max(need, top.y - rise);
  }
  return need === -Infinity ? plane : need;
}
/** Poses all over the anvil and past both its ends, along it and across it, level and tilted. */
function* spread(seed: number, count: number): Generator<{ grip: Grip; pose: BarPose; rollRad: number }> {
  const random = dice(seed);
  for (let n = 0; n < count; n++) yield {
    grip: { end: random() < 0.5 ? 'tang' : 'tip', fromEndM: 0 },
    rollRad: Math.floor(random() * 4) * (Math.PI / 2) + (random() < 0.3 ? 0.3 : 0),
    pose: n % 2
      ? { x: -0.55 + 0.75 * random(), z: 0.03 + 0.5 * random(), tiltRad: n % 3 ? 0.5 * (random() - 0.5) : 0, across: true }
      : { x: -0.9 + 1.05 * random(), z: 0.24 * (random() - 0.5), tiltRad: n % 3 ? 0.5 * (random() - 0.5) : 0 },
  };
}

describe('the rest of a bent bar', () => {
  it.each([['a gentle curve', 0.05], ['a hook', 0.35], ['straight, but laid across', 0]] as const)('%s: exactly the height of the rule, in any pose', (_name, most) => {
    const shape = bentBar(7, most);
    for (const { grip, pose, rollRad } of spread(11, 150)) {
      if (most === 0 && !pose.across) continue;
      const height = heightOf(shape, grip, pose, rollRad);
      expect(restHeight(shape, grip, pose, rollRad, ANVIL)).toBe(height);
      expect(solveContact(shape, grip, pose, rollRad, ANVIL).heldY).toBe(height);
    }
  });

  it('follows the bar when a blow changes its shape in place, and another bar', () => {
    const shape = bentBar(3, 0.1), other = bentBar(5, 0.2), grip: Grip = { end: 'tang', fromEndM: 0 };
    const pose = { x: -0.2, z: 0, tiltRad: 0.05 };
    const changes: ((s: BilletShape) => void)[] = [
      (s) => { s.bend![2 * 30] = -0.5; },
      (s) => s.section.forEach((x, k) => { s.section[k] = 1.2 * x; }),
      (s) => s.offset.forEach((x, k) => { s.offset[k] = x + 0.004 * (k / N); }),
      (s) => s.ds.forEach((x, k) => { s.ds[k] = 1.1 * x; }),
    ];
    let before = restHeight(shape, grip, pose, 0, ANVIL);
    for (const change of changes) {
      change(shape);
      const now = restHeight(shape, grip, pose, 0, ANVIL);
      expect(now).toBe(heightOf(shape, grip, pose, 0));
      expect(now).not.toBe(before);
      expect(restHeight(other, grip, pose, 0, ANVIL)).toBe(heightOf(other, grip, pose, 0));
      before = now;
    }
  });

  it('a key held at the stop works the outline out once, not once for every pose it tries', () => {
    // The hook of a finished bend, past the heel, and `A`: the hook would have to climb onto the face.
    const shape = forge.createStock(STOCK);
    shape.bend = new Float32Array(N * 2);
    for (let i = 24; i < 28; i++) shape.bend[2 * i] = -0.35;
    const ctx = { shape, grip: { end: 'tang', fromEndM: 0 } as const, rollRad: 0, anvil: ANVIL, overFace: true };
    let pose: BarPose = { x: 0.12, z: 0, tiltRad: 0 };
    for (let n = 0; n < 200; n++) pose = resolvePose(pose, { x: -0.01, z: 0, tiltRad: 0 }, ctx);
    expect(pose.x).toBeGreaterThan(REACH.x[0]);
    expect(strain({ ...pose, x: pose.x - 0.001 }, ctx)).toBeGreaterThan(0);

    const cos = vi.spyOn(Math, 'cos');
    try {
      const stopped = resolvePose(pose, { x: -0.01, z: 0, tiltRad: 0 }, ctx);
      expect(stopped.x).toBeCloseTo(pose.x, 5);
      // About twenty poses. Each point of each outline used to take the angle again: 73 000 calls.
      expect(cos.mock.calls.length).toBeLessThan(200);
      cos.mockClear();
      const contact = solveContact(shape, ctx.grip, pose, 0, ANVIL);
      surfaceAcross(shape, ctx.grip, pose, 0, ANVIL, contact, 40);
      patchAcross(shape, ctx.grip, pose, 0, ANVIL, contact, 40);
      expect(cos.mock.calls.length).toBeLessThan(200);
    } finally {
      cos.mockRestore();
    }
  });
});
