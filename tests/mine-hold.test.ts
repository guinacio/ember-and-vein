/** What is held stays out of the rock: a pick a metre ahead of the eye went through every wall that was looked at from near. */
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { MiningTool } from '../src/contracts/mining';
import { drawnInM, HOLDS, inHands, newPose } from '../src/core/mine/grips';

const camera = new PerspectiveCamera();
const tip = new Vector3(0.06, 0.02, 0);
/** How far ahead of the eye the working end is (m). */
const aheadM = (tool: MiningTool, rockM: number) => {
  const { rest } = HOLDS[tool], { position, quaternion } = inHands(newPose(), tip, rest, camera, drawnInM(rest, rockM));
  const held = new Object3D();
  held.position.copy(position);
  held.quaternion.copy(quaternion);
  return -held.localToWorld(tip.clone()).z;
};

it('the working end stays before the rock, and out of the eyes', () => {
  for (const tool of Object.keys(HOLDS) as MiningTool[]) {
    const farM = aheadM(tool, 2);
    expect(farM, tool).toBeCloseTo(-HOLDS[tool].rest.at[2], 6);
    for (const rockM of [1.2, 0.9, 0.7, 0.55]) {
      expect(aheadM(tool, rockM), `${tool}, rock at ${rockM} m`).toBeLessThan(rockM);
      expect(aheadM(tool, rockM), `${tool}, rock at ${rockM} m`).toBeGreaterThanOrEqual(0.45 - 1e-9);
    }
  }
});
