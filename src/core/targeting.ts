/** What the reticle is resting on. */
import * as THREE from 'three';
import type { InteractableId, SmithyWorld } from '../contracts/world';
import type { PieceLocation } from '../contracts/workpiece';

export const REACH_M = 2.0;
/** As far as an arm goes with a stoop, straight down from the eye (m). */
const LONGEST_M = 2.65;

/** How far along the line of sight a reach over the floor goes (m): what lies low is stooped for, not out of reach. */
export function alongSight(direction: Readonly<THREE.Vector3>, reachM = REACH_M): number {
  return Math.min(reachM + LONGEST_M - REACH_M, reachM / Math.max(1e-3, Math.hypot(direction.x, direction.z)));
}

/** Base game: what a Journey changes. Absent in Free forge. */
export interface TargetingLimits {
  /** The station works, and the bar may rest there. */
  usable(id: InteractableId): boolean;
  /** Something nearer has the reticle: nothing beyond this (m) counts. */
  withinM(): number;
}

export function createTargeting(world: Pick<SmithyWorld, 'interactables'>, billet: THREE.Object3D, limits?: TargetingLimits) {
  const raycaster = new THREE.Raycaster();
  const centre = new THREE.Vector2(0, 0);

  return function target(camera: THREE.Camera, location: PieceLocation): InteractableId | null {
    raycaster.setFromCamera(centre, camera);
    raycaster.far = limits ? Math.min(alongSight(raycaster.ray.direction), limits.withinM()) : REACH_M;
    let best: { id: InteractableId; distance: number } | null = null;
    const consider = (id: InteractableId, object: THREE.Object3D) => {
      if (limits && !limits.usable(id)) return;
      const hit = raycaster.intersectObject(object, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { id, distance: hit.distance };
    };
    for (const { id, object } of world.interactables) consider(id, object);
    // Looking at the bar counts as looking at whatever it is resting on.
    if (location !== 'held') {
      billet.updateWorldMatrix(true, false);
      consider(location, billet);
    }
    return (best as { id: InteractableId } | null)?.id ?? null;
  };
}
