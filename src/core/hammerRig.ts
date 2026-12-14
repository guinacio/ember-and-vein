/**
 * Poses the hammer so that its striking face meets a point on the work, and marks that point. The cross-peen's edge
 * lies across the bar or, turned by the hammer's yaw (strike v2 phase B), along it.
 */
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
  const ALONG = new THREE.Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.anvil.quaternion);
  const flip = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
  const orientation = new THREE.Quaternion();
  const swing = new THREE.Quaternion();
  const head = new THREE.Vector3();
  const across = new THREE.Quaternion();
  const handle = new THREE.Vector3();
  const side = new THREE.Vector3();
  const basis = new THREE.Matrix4();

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
    /**
     * `tiltRad` angles the face across the bar about the anvil's long axis; positive lowers the side toward the smith.
     * `yawRad` turns the peen's edge about the vertical from across the bar (0) to along it (π/2); the face ignores it.
     */
    pose(hit: THREE.Vector3, angle: number, kind: HammerKind, tiltRad = 0, yawRad = 0) {
      hammer.visible = true;
      marks.visible = true;
      // At the height of the bar's top, so the far tick is not hidden behind it.
      marks.position.set(hit.x, hit.y, hit.z);
      handleToward(handle, toward, ALONG, kind === 'peen' ? yawRad : null);
      side.crossVectors(handle, UP);
      orientation.setFromRotationMatrix(basis.makeBasis(side, handle, UP));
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

/**
 * The handle's line, grip to head, flat on the floor. The cross-peen's edge lies along the hammer's side axis, square
 * to the handle, so the handle lies square to the edge: across the bar it runs along the bar, along the bar it runs
 * across. Of the two ways the handle can lie, the one nearer the rest pose `toward`, so the grip stays in the smith's
 * right hand. `yawRad` null keeps the rest pose (the flat face).
 */
export function handleToward(out: THREE.Vector3, toward: THREE.Vector3, along: THREE.Vector3, yawRad: number | null) {
  if (yawRad === null) return out.copy(toward);
  // The edge: square to the bar at yaw 0, turned about the vertical by the yaw. The handle is square to the edge.
  const ax = along.x, az = along.z, len = Math.hypot(ax, az) || 1;
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  const ex = (-az * c + ax * s) / len, ez = (ax * c + az * s) / len;
  out.set(ez, 0, -ex);
  return out.dot(toward) < 0 ? out.negate() : out;
}
