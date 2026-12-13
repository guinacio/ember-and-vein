/** First-person camera, with the glide into and out of station focus. */
import * as THREE from 'three';
import { WORLD } from '../contracts/constants';
import type { SmithyWorld } from '../contracts/world';

const WALK_FOV = 70;
const FOCUS_FOV = 52;
const HEARTH_FOV = 55;

export function createCameraRig(world: SmithyWorld, aspect: number) {
  const camera = new THREE.PerspectiveCamera(WALK_FOV, aspect, 0.05, 120);
  const walkPosition = new THREE.Vector3();
  const walkRotation = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  type Focus = { position: THREE.Vector3; target: THREE.Vector3 };
  const focusRotation = new THREE.Quaternion();
  const focusPosition = new THREE.Vector3();
  let focusOf: Focus | null = null;
  const aimAt = (focus: Focus) => {
    if (focus === focusOf) return;
    focusOf = focus;
    focusPosition.copy(focus.position);
    focusRotation.setFromRotationMatrix(new THREE.Matrix4().lookAt(focus.position, focus.target, camera.up));
  };
  aimAt(world.anvilCamera);
  let blend = 0;
  let hearthZoom = 0;
  let impulse = 0;

  return {
    camera,
    resize(nextAspect: number) {
      camera.aspect = nextAspect;
      camera.updateProjectionMatrix();
    },
    /** A short damped knock, for a landed blow. */
    kick(strength01: number) {
      impulse = 0.004 * (0.4 + strength01);
    },
    /** `focus` is the station-focus view to glide to (default the anvil's); it is adopted only while focused. */
    update(dtS: number, player: { x: number; z: number; yaw: number; pitch: number }, focused: boolean, watchHearth = false,
      focus: Focus = world.anvilCamera) {
      if (focused) aimAt(focus);
      blend += ((focused ? 1 : 0) - blend) * (1 - Math.exp(-dtS * 9));
      impulse *= Math.exp(-dtS * 22);
      walkPosition.set(player.x, WORLD.eyeHeightM, player.z);
      walkRotation.setFromEuler(euler.set(player.pitch, player.yaw, 0));
      camera.position.lerpVectors(walkPosition, focusPosition, blend);
      camera.position.y -= impulse;
      camera.quaternion.slerpQuaternions(walkRotation, focusRotation, blend);
      hearthZoom += (Number(watchHearth) - hearthZoom) * (1 - Math.exp(-dtS * 5));
      const fov = THREE.MathUtils.lerp(THREE.MathUtils.lerp(WALK_FOV, HEARTH_FOV, hearthZoom), FOCUS_FOV, blend);
      if (Math.abs(fov - camera.fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
    },
  };
}
