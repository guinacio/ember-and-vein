/** Poses the hammer so that its striking face meets a point on the work, and marks that point. */
import * as THREE from 'three';
import type { HammerKind } from '../contracts/billet';
import type { SmithyWorld } from '../contracts/world';

const UP = new THREE.Vector3(0, 1, 0);
const HEAD_HALF_HEIGHT = 0.025;
/** The handle comes in from the right hand, so it does not lie across the line of sight. */
const GRIP_YAW_RAD = 0.75;
/** Aim ticks lie this far either side of the bar's centre line. */
const TICK_OFFSET_M = 0.024;

export function createHammerRig(world: SmithyWorld) {
  const hammer = world.hammer;
  // Measured before posing: grip at origin, head at the +Y end, face toward -Z.
  const box = new THREE.Box3().setFromObject(hammer);
  const headY = box.max.y - HEAD_HALF_HEIGHT;
  hammer.visible = false;
  world.scene.add(hammer);

  const toward = world.anvilCamera.target
    .clone()
    .sub(world.anvilCamera.position)
    .setY(0)
    .normalize()
    .applyAxisAngle(UP, GRIP_YAW_RAD);
  const side = new THREE.Vector3().crossVectors(toward, UP);
  const base = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, toward, UP));
  const flip = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
  const orientation = new THREE.Quaternion();
  const swing = new THREE.Quaternion();
  const head = new THREE.Vector3();
  const across = new THREE.Quaternion();
  const ALONG = new THREE.Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.anvil.quaternion);

  // Two chalk ticks flanking the bar where the next blow will land.
  const marks = new THREE.Group();
  const tickGeometry = new THREE.BoxGeometry(0.0025, 0.001, 0.012);
  const tickMaterial = new THREE.MeshBasicMaterial({ color: 0xdfd3ba });
  for (const sign of [-1, 1]) {
    const tick = new THREE.Mesh(tickGeometry, tickMaterial);
    tick.position.z = sign * TICK_OFFSET_M;
    marks.add(tick);
  }
  marks.quaternion.copy(world.billetAnchors.anvil.quaternion);
  marks.visible = false;
  world.scene.add(marks);

  return {
    hide() {
      hammer.visible = false;
      marks.visible = false;
    },
    /** `tiltRad` angles the face across the bar about the anvil's long axis; positive lowers the side toward the smith. */
    pose(hit: THREE.Vector3, angle: number, kind: HammerKind, tiltRad = 0) {
      hammer.visible = true;
      marks.visible = true;
      // At the height of the bar's top, so the far tick is not hidden behind it.
      marks.position.set(hit.x, hit.y, hit.z);
      orientation.copy(base);
      if (kind === 'peen') orientation.multiply(flip);
      head.set(0, headY, kind === 'face' ? box.min.z : box.max.z).applyQuaternion(orientation);
      hammer.position.copy(hit).sub(head);
      hammer.quaternion.copy(swing.setFromAxisAngle(side, angle)).multiply(orientation);
      if (tiltRad !== 0) {
        across.setFromAxisAngle(ALONG, tiltRad);
        hammer.position.sub(hit).applyQuaternion(across).add(hit);
        hammer.quaternion.premultiply(across);
      }
    },
  };
}
