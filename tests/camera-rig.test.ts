/** The eye above the floor the player stands on. The glide to a station's view is covered by the browser runs. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WORLD } from '../src/contracts/constants';
import { createCameraRig } from '../src/core/cameraRig';

const view = { position: new Vector3(0, 1.26, 0), target: new Vector3(0, 0.8, -0.5) };
const at = (y: number) => ({ x: 1, y, z: 2, yaw: 0.4, pitch: -0.1 });

describe('camera rig', () => {
  it('stands the eye exactly at eye height on the smithy floor', () => {
    const rig = createCameraRig(view, 16 / 9);
    rig.update(1 / 60, at(0), false);
    expect(rig.camera.position.toArray()).toEqual([1, WORLD.eyeHeightM, 2]);
  });

  it('follows the floor, and comes down for a crouch', () => {
    const rig = createCameraRig(view, 16 / 9);
    rig.update(1 / 60, at(-3), false);
    expect(rig.camera.position.y).toBeCloseTo(WORLD.eyeHeightM - 3, 12);
    rig.update(1 / 60, at(-3), false, false, undefined, 0.5);
    expect(rig.camera.position.y).toBeCloseTo(WORLD.eyeHeightM - 3.5, 12);
  });

  it('glides to the default view when focused and none is named', () => {
    const rig = createCameraRig(view, 16 / 9);
    rig.update(10, at(0), true);
    expect(rig.camera.position.distanceTo(view.position)).toBeLessThan(1e-6);
  });
});
