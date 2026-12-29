/**
 * Small movements of the view that belong to no camera: it rises over a step instead of jumping, glides up a ledge, and is
 * jolted by a blow or a fall. The body itself is where the rules say; this is only how it is seen, in either place.
 */
import * as THREE from 'three';
import type { AreaFrame, AreaHost } from '../areas/area';

/** A greater change of height at once is no step but another place (m). */
const STEP_MOST_M = 0.7;
const SETTLE_PER_S = 9;
const CLIMB_PER_S = 4.5;
/** Leaning in brings the eye this much nearer to what it looks at (m), but never nearer than that. */
const LEAN_M = 0.6, NEAREST_M = 0.45;
const LEANS_PER_S = 7;
/** The jolt: a stiff spring, gone in a fifth of a second. */
const STIFF = 1500, DAMP = 34;

export function createEye(host: AreaHost) {
  const { camera, player } = host;
  const behind = new THREE.Vector3(), ahead = new THREE.Vector3();
  let leanM = 0, leansTo = 0;
  let lastY: number | null = null;
  let place = host.place();
  let climbing = false;
  let joltM = 0, joltV = 0;
  let doneAtS = -1;
  return {
    /** Metres a second downwards, at once. */
    jolt(speed: number) {
      if (!host.settings().steadyView) joltV -= speed;
    },
    /** Right button: lean in to what lies so far off (m), or stand up again (null). Asked every frame while the player is free. */
    lean(awayM: number | null) {
      leansTo = awayM === null ? 0 : Math.min(LEAN_M, Math.max(0, awayM + leanM - NEAREST_M));
    },
    /** The body has just been lifted from here to where it is: the eye follows. */
    climbed(from: Readonly<{ x: number; y: number; z: number }>) {
      behind.set(from.x - player.x, from.y - player.y, from.z - player.z);
      lastY = player.y;
      climbing = true;
    },
    /** Once a frame after the camera has moved, whoever asks first. */
    settle({ dtS, timeS, active }: AreaFrame) {
      if (doneAtS === timeS) return;
      doneAtS = timeS;
      if (place !== host.place()) {
        // The bend is no step, but the floor there is one: nothing to smooth.
        place = host.place();
        lastY = player.y;
      }
      const rose = player.y - (lastY ?? player.y);
      lastY = player.y;
      if (Math.abs(rose) < STEP_MOST_M) behind.y -= rose;
      behind.multiplyScalar(Math.exp(-dtS * (climbing ? CLIMB_PER_S : SETTLE_PER_S)));
      if (behind.lengthSq() < 1e-6) {
        behind.setScalar(0);
        climbing = false;
      }
      if (active) for (let left = Math.min(dtS, 0.1); left > 0; left -= 0.008) {
        const h = Math.min(left, 0.008);
        joltV += (-STIFF * joltM - DAMP * joltV) * h;
        joltM += joltV * h;
      }
      leanM += (leansTo - leanM) * (1 - Math.exp(-dtS * LEANS_PER_S));
      if (leanM > 1e-3) camera.position.addScaledVector(camera.getWorldDirection(ahead), leanM);
      camera.position.add(behind);
      camera.position.y += joltM;
      camera.updateMatrixWorld();
    },
  };
}
export type Eye = ReturnType<typeof createEye>;
