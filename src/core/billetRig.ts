/** The bar in the world: its shape, its mesh, the tongs, and where they sit. */
import * as THREE from 'three';
import { BILLET, IMMERSION_FROM, STOCK, TEMP_K } from '../contracts/constants';
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeResult } from '../contracts/billet';
import type { SimSnapshot } from '../contracts/sim';
import type { SmithyWorld } from '../contracts/world';
import type { BilletLocation } from '../game/session';
import { forge } from '../forge';
import { createBilletView } from '../render';

/** Camera-space pose of a bar carried in the left hand. */
const HELD_POSITION = new THREE.Vector3(-0.24, -0.25, -0.46);
const HELD_ROTATION = new THREE.Quaternion().setFromUnitVectors(
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0.5, 0.14, -0.855).normalize(),
);

export function createBilletRig(world: SmithyWorld) {
  const buffers = forge.createMeshBuffers();
  let shape: BilletShape = forge.createStock(STOCK);
  forge.writeMesh(shape, buffers);

  const view = createBilletView(buffers);
  const root = new THREE.Group();
  const roll = new THREE.Group();
  roll.add(view.mesh, world.tongs);
  root.add(roll);
  world.scene.add(root);

  const changed = () => {
    forge.writeMesh(shape, buffers);
    view.markGeometryChanged();
  };

  /** Extent of one station along the rolled "up" axis: y = v cos(roll) - u sin(roll). */
  const extent = (station: number, rollRad: number) => {
    let min = Infinity;
    let max = -Infinity;
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (station * BILLET.radial + j) * 2;
      const y = shape.section[k + 1]! * Math.cos(rollRad) - shape.section[k]! * Math.sin(rollRad);
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    return { min, max };
  };

  const stationAt = (atM: number) => {
    let end = 0;
    for (let i = 0; i < BILLET.stations; i++) {
      end += shape.ds[i]!;
      if (atM <= end) return i;
    }
    return BILLET.stations - 1;
  };

  return {
    mesh: view.mesh,
    shape: () => shape,
    summary: () => forge.summarize(shape),
    lengthM: () => forge.lengthM(shape),
    volumeM3: () => forge.volumeM3(shape),

    reset() {
      shape = forge.createStock(STOCK);
      changed();
      // The old bar's glow must not carry over while the worker catches up.
      const none = new Float32Array(BILLET.stations);
      view.setHeat(new Float32Array(BILLET.stations).fill(TEMP_K.ambient), none, none);
    },

    strike(state: BilletMaterialState, input: StrikeInput): StrikeResult {
      const result = forge.applyStrike(shape, state, input, STOCK.carbonPct);
      changed();
      return result;
    },

    /** World point on top of the bar, for the hammer to land on. Assumes it is on the anvil. */
    surfacePoint(atM: number, rollRad: number, target: THREE.Vector3): THREE.Vector3 {
      root.updateMatrixWorld();
      return root.localToWorld(target.set(atM, extent(stationAt(atM), rollRad).max, 0));
    },

    place(location: BilletLocation, camera: THREE.Camera, rollRad: number) {
      roll.rotation.x = rollRad;
      world.tongs.visible = location !== 'rack';
      if (location === 'held') {
        camera.updateMatrixWorld();
        root.position.copy(HELD_POSITION).applyMatrix4(camera.matrixWorld);
        root.quaternion.copy(camera.quaternion).multiply(HELD_ROTATION);
        return;
      }
      const anchor = world.billetAnchors[location];
      root.position.copy(anchor.position);
      root.quaternion.copy(anchor.quaternion);
      if (location === 'anvil') {
        // Rest the lowest part of the bar that lies over the face on the face.
        let lowest = 0;
        const first = Math.floor(BILLET.stations * IMMERSION_FROM.anvil);
        for (let i = first; i < BILLET.stations; i++) lowest = Math.min(lowest, extent(i, rollRad).min);
        root.position.y -= lowest;
      }
    },

    showHeat(snapshot: SimSnapshot) {
      const damage = snapshot.crack.map((crack, i) => Math.max(crack, snapshot.burn[i]!));
      view.setHeat(snapshot.surfaceK, snapshot.scale01, damage);
    },
  };
}
