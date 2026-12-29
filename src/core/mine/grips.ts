/**
 * How each tool is held: where it rests in the hands, where it is when drawn back, and how it lies on the rock. Every tool
 * works along its own +X with the handle toward +Z (`world/mine/tools.ts`, and a bar's tip in the forge).
 */
import * as THREE from 'three';
import type { Item } from '../../contracts/item';
import type { MiningTool } from '../../contracts/mining';
import { forge } from '../../forge';

export interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}
export const newPose = (): Pose => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion() });

const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const basis = new THREE.Matrix4();
/** The tool with its working end, `tip` in its own frame, on `at`, driving along `into`, its handle toward `hands`. */
export function onRock(out: Pose, tip: Readonly<THREE.Vector3>, at: THREE.Vector3, into: THREE.Vector3, hands: THREE.Vector3): Pose {
  x.copy(into).normalize();
  z.subVectors(hands, at);
  z.addScaledVector(x, -z.dot(x));
  if (z.lengthSq() < 1e-6) z.set(x.z, 0, -x.x);
  z.normalize();
  y.crossVectors(z, x);
  out.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
  out.position.copy(tip).applyQuaternion(out.quaternion).negate().add(at);
  return out;
}

export function blend(out: Pose, a: Pose, b: Pose, t: number): Pose {
  out.position.lerpVectors(a.position, b.position, t);
  out.quaternion.slerpQuaternions(a.quaternion, b.quaternion, t);
  return out;
}

type Triple = readonly [number, number, number];
/** Before the camera (x right, y up, -z ahead): the working end, where it points, and where the hands are. */
interface Hold {
  rest: { at: Triple; into: Triple; hands: Triple };
  /** Drawn back for a full swing. */
  back: { at: Triple; into: Triple; hands: Triple };
}
export const HOLDS: Readonly<Record<MiningTool, Hold>> = {
  pick: {
    rest: { at: [0.12, -0.36, -0.98], into: [-0.75, -0.35, -0.55], hands: [0.5, -0.62, -0.3] },
    back: { at: [0.02, 0.46, -0.8], into: [-0.15, 0.6, -0.78], hands: [0.34, -0.3, -0.35] },
  },
  sledge: {
    rest: { at: [0.14, -0.36, -0.95], into: [-0.7, -0.35, -0.6], hands: [0.48, -0.64, -0.28] },
    back: { at: [0.08, 0.46, -0.75], into: [-0.12, 0.6, -0.78], hands: [0.34, -0.32, -0.35] },
  },
  hammer: {
    rest: { at: [0.16, -0.17, -0.62], into: [-0.35, -0.35, -0.85], hands: [0.32, -0.42, -0.3] },
    back: { at: [0.3, 0.14, -0.55], into: [-0.2, 0.3, -0.93], hands: [0.42, -0.35, -0.25] },
  },
  drill: {
    rest: { at: [-0.05, -0.12, -0.8], into: [-0.25, 0.3, -0.9], hands: [-0.3, -0.5, -0.3] },
    back: { at: [-0.05, -0.12, -0.8], into: [-0.25, 0.3, -0.9], hands: [-0.3, -0.5, -0.3] },
  },
  wedge: {
    rest: { at: [0.06, -0.14, -0.55], into: [-0.3, 0.2, -0.9], hands: [0.3, -0.4, -0.3] },
    back: { at: [0.06, -0.14, -0.55], into: [-0.3, 0.2, -0.9], hands: [0.3, -0.4, -0.3] },
  },
  bar: {
    rest: { at: [-0.05, -0.22, -1.05], into: [-0.5, 0.3, -0.85], hands: [0.4, -0.6, -0.2] },
    back: { at: [-0.05, -0.22, -1.05], into: [-0.5, 0.3, -0.85], hands: [0.4, -0.6, -0.2] },
  },
};

const [at, into, hands] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** What is held stays this far off the rock before the eye (m), and no nearer to the eye than this. */
const OFF_ROCK_M = 0.08, NEAREST_M = 0.45;
/** How far a hold is to be drawn in with rock `rockM` ahead (m), so that the working end does not go into it. */
export const drawnInM = (hold: Hold['rest'], rockM: number): number => Math.max(0, Math.min(-hold.at[2] - NEAREST_M, OFF_ROCK_M - hold.at[2] - rockM));

/** One of those holds in the world, for the camera as it is, drawn in this far (m). */
export function inHands(out: Pose, tip: Readonly<THREE.Vector3>, hold: Hold['rest'], camera: THREE.Camera, inM = 0): Pose {
  at.fromArray(hold.at).setZ(hold.at[2] + inM).applyMatrix4(camera.matrixWorld);
  into.fromArray(hold.into).transformDirection(camera.matrixWorld);
  hands.fromArray(hold.hands).setZ(hold.hands[2] + inM).applyMatrix4(camera.matrixWorld);
  return onRock(out, tip, at, into, hands);
}

/** The working end in the item's own frame, and how far its struck end lies behind it (m). */
export function endOf(item: Readonly<Item>): { tip: THREE.Vector3; lengthM: number } {
  if (item.kind === 'piece') {
    const lengthM = forge.lengthM(item.piece.shape);
    return { tip: new THREE.Vector3(lengthM / 2, 0.012, 0), lengthM };
  }
  if (item.kind === 'part') return { tip: new THREE.Vector3(0.05, 0.015, 0), lengthM: 0.1 };
  const thing = item.kind === 'thing' ? item.thing : '';
  const [reach, height, lengthM] = thing === 'sledge' ? [0.08, 0.031, 0.16] : thing === 'pryBar' ? [0.46, 0.0165, 0.92] : [0.055, 0.02, 0.11];
  return { tip: new THREE.Vector3(reach, height, 0), lengthM };
}

/** A drill is held a little below the line of sight, so that whoever strikes it can see its head. */
export function belowSight(out: THREE.Vector3, camera: THREE.Camera): THREE.Vector3 {
  const { elements: e } = camera.matrixWorld;
  return out.set(out.x + 0.25 * e[4]! - 0.1 * e[0]!, out.y + 0.25 * e[5]! - 0.1 * e[1]!, out.z + 0.25 * e[6]! - 0.1 * e[2]!).normalize();
}
