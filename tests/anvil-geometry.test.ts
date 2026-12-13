/** The anvil data contract is consistent with itself and with the anvil camera side (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import { WORLD } from '../src/contracts/constants';
import { ANVIL, ANVIL_GEOMETRY as g, BAR_POSES } from '../src/world/layout';

describe('anvil geometry', () => {
  it('sits on the stump at face height', () => {
    expect(g.origin).toEqual([ANVIL.x, WORLD.anvilFaceHeightM, ANVIL.z]);
  });

  it('runs horn, step, face from -x to +x without gaps', () => {
    expect(g.horn[0]!.x).toBeLessThanOrEqual(g.step.x0 + 0.011);
    expect(g.step.x1).toBe(g.face.x0);
    expect(g.face.x0).toBeLessThan(g.face.x1);
    for (let i = 1; i < g.horn.length; i++) {
      expect(g.horn[i]!.x).toBeLessThan(g.horn[i - 1]!.x);
      expect(g.horn[i]!.radius).toBeLessThan(g.horn[i - 1]!.radius);
    }
  });

  it('keeps the step and horn below the face', () => {
    expect(g.step.topY).toBeLessThan(0);
    for (const s of g.horn) expect(s.axisY + s.radius).toBeLessThan(0);
  });

  it('places both holes on the face, clear of its ends', () => {
    expect(g.hardy.x - g.hardy.halfSize).toBeGreaterThan(g.face.x0);
    expect(g.hardy.x + g.hardy.halfSize).toBeLessThan(g.face.x1);
    expect(g.pritchel.x + g.pritchel.radius).toBeLessThan(g.hardy.x - g.hardy.halfSize);
    expect(g.hardy.halfSize).toBeLessThan(g.face.halfWidth);
  });

  it('rests today\'s bar over the face', () => {
    const tang = BAR_POSES.anvil.tang[0] - ANVIL.x;
    expect(tang).toBeGreaterThan(g.step.x0);
    expect(tang + 0.3).toBeLessThan(g.face.x1);
  });
});
