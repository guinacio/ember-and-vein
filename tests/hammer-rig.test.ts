/**
 * The 3D hammer for each die (strike v2 phase B): the cross-peen's edge lies across the bar, or along it once R turns
 * it, and whichever way the head turns, its striking edge stays on the point where the blow lands.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import type { SmithyWorld } from '../src/contracts/world';
import { createHammerRig, handleToward } from '../src/core/hammerRig';
import { PEEN_YAW_RAD } from '../src/game/hammering';
import { createSmithy } from '../src/world';

let world: SmithyWorld;
let box: Box3;
let rig: ReturnType<typeof createHammerRig>;
beforeAll(() => {
  world = createSmithy();
  // The rig measures the hammer unposed, as here: grip at the origin, head at +Y, face toward -Z, peen toward +Z.
  box = new Box3().setFromObject(world.hammer);
  rig = createHammerRig(world);
}, 60_000);

const UP = new Vector3(0, 1, 0);
const along = () => new Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.anvil.quaternion);
/** The hammer's side axis in the world: the line of the cross-peen's edge. */
const edge = () => new Vector3(1, 0, 0).applyQuaternion(world.hammer.quaternion);
/** The middle of the striking face or the peen's edge, in the world (the rig's own HEAD_HALF_HEIGHT, 25 mm). */
function strikingPoint(kind: 'face' | 'peen') {
  world.hammer.updateMatrixWorld(true);
  return world.hammer.localToWorld(new Vector3(0, box.max.y - 0.025, kind === 'face' ? box.min.z : box.max.z));
}

describe('handleToward: the handle lies square to the peen edge, the grip in the right hand', () => {
  const toward = new Vector3(-0.738, 0, -0.675).normalize();
  const bar = new Vector3(1, 0, 0);

  it('keeps the rest pose for the flat face', () => {
    expect(handleToward(new Vector3(), toward, bar, null).toArray()).toEqual(toward.toArray());
  });

  it('across the bar the handle runs along it, along the bar the handle runs across, each nearer the rest pose', () => {
    const across = handleToward(new Vector3(), toward, bar, PEEN_YAW_RAD.across);
    const turned = handleToward(new Vector3(), toward, bar, PEEN_YAW_RAD.along);
    expect(Math.abs(across.dot(bar))).toBeCloseTo(1, 9);
    expect(Math.abs(turned.dot(bar))).toBeCloseTo(0, 9);
    for (const h of [across, turned]) {
      expect(h.length()).toBeCloseTo(1, 9);
      expect(Math.abs(h.y)).toBe(0);
      expect(h.dot(toward)).toBeGreaterThan(0);
    }
  });
});

describe('the hammer rig turns the head for the peen along the bar', () => {
  const hit = () => world.billetAnchors.anvil.position.clone().add(new Vector3(0.02, 0.012, 0));

  it('the peen edge lies across the bar at yaw 0 and along it at π/2', () => {
    rig.pose(hit(), 0, 'peen', 0, PEEN_YAW_RAD.across);
    expect(Math.abs(edge().dot(along()))).toBeCloseTo(0, 6);
    expect(Math.abs(edge().dot(UP))).toBeCloseTo(0, 6);
    rig.pose(hit(), 0, 'peen', 0, PEEN_YAW_RAD.along);
    expect(Math.abs(edge().dot(along()))).toBeCloseTo(1, 6);
  });

  it('for every die the striking edge or face sits on the point where the blow lands', () => {
    for (const [kind, yaw] of [['face', 0], ['peen', PEEN_YAW_RAD.across], ['peen', PEEN_YAW_RAD.along]] as const) {
      const at = hit();
      rig.pose(at, 0, kind, 0, yaw);
      expect(strikingPoint(kind).distanceTo(at)).toBeLessThan(1e-6);
      // Tilted across the bar, the head turns about the point too.
      rig.pose(at, 0, kind, 0.2, yaw);
      expect(strikingPoint(kind).distanceTo(at)).toBeLessThan(1e-6);
    }
  });

  it('the flat face takes no yaw: its pose is the rest pose whatever the yaw', () => {
    rig.pose(hit(), 0.3, 'face', 0, 0);
    const rest = { p: world.hammer.position.clone(), q: world.hammer.quaternion.clone() };
    rig.pose(hit(), 0.3, 'face', 0, Math.PI / 2);
    expect(world.hammer.position.distanceTo(rest.p)).toBeLessThan(1e-6);
    expect(world.hammer.quaternion.angleTo(rest.q)).toBeLessThan(1e-6);
  });

  it('the swing lifts the head in the handle plane: a raised peen along the bar keeps its edge along the bar', () => {
    rig.pose(hit(), 0.6, 'peen', 0, PEEN_YAW_RAD.along);
    expect(Math.abs(edge().dot(along()))).toBeCloseTo(1, 6);
    expect(strikingPoint('peen').y).toBeGreaterThan(hit().y + 0.05);
  });
});
