/** Rock as the core reports it (track M, docs/02 §6.1): walls by chunk, loose blocks and heaps, all in one material. */
import * as THREE from 'three';
import type { PlaceId } from '../../contracts/place';
import { ROCK, type RockBody, type RockSnapshot } from '../../contracts/rock';
import { SITE } from '../../contracts/site';
import { layerRow } from './grounds';
import { createRockMaterial } from './material';
import { createLoose } from './loose';
import { chunkRaycast } from './pick';
import { heapBuffers, OWN_ROWS, rockGeometry } from './shapes';

export { layerLook } from './grounds';
export { BED_UP, createTimberMaterial } from './material';
export { rockNoise } from './noise';
export { truly } from './truly';

export interface RockView {
  /** Moved into the scene the player is in. */
  readonly group: THREE.Group;
  /** Solid rock, for the reticle: a hit's `faceIndex` counts triangles of the chunk in `userData.chunk`. It is met where it is drawn. */
  readonly solid: THREE.Group;
  /** Each loose piece, for the reticle; `userData.heap` says which are heaps. They are drawn all at once, so these are not visible themselves. */
  readonly bodies: ReadonlyMap<number, THREE.Mesh>;
  apply(snapshot: Pick<RockSnapshot, 'chunks' | 'dropped' | 'bodies'>, layers: readonly string[]): void;
  /** A heap as an item, in the same stone. Whoever has it frees it. */
  heap(stuff: string, massKg: number, seed: number): THREE.Mesh;
  /**
   * From the yard only the bog's rock is seen, in the sun: round the bend it is dark. In the mine what is far from the flame
   * throws no shadow, for that is most of what a long drift costs.
   */
  seenFrom(place: PlaceId, flame: THREE.Vector3): void;
  /** A wall and a loose piece that show nothing, so that a scene has their shaders before rock is seen in it. */
  primer(): THREE.Object3D;
}

/** How far from the flame that is (m). */
const SHADOWS_M = 7;

export function createRockView(): RockView {
  const group = new THREE.Group();
  const solid = new THREE.Group();
  group.name = 'rock';
  group.add(solid);
  const material = createRockMaterial();
  const chunks = new Map<string, THREE.Mesh>();
  const bodies = new Map<number, THREE.Mesh>();
  const nothing = () => rockGeometry({ positions: new Float32Array(9), normals: new Float32Array(9), ground: new Uint8Array(12), planes: new Uint8Array(1) }, OWN_ROWS);
  const loose = createLoose(material, nothing());
  group.add(loose.mesh);

  const box = new THREE.Box3();
  const drop = (mesh: THREE.Mesh | undefined) => {
    mesh?.removeFromParent();
    mesh?.geometry.dispose();
  };
  const solidMesh = (geometry: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const bodyGeometry = (body: RockBody, rowOf: readonly number[]) =>
    body.mesh ? rockGeometry(body.mesh, rowOf, body.position) : rockGeometry(heapBuffers(body.kg, body.id), OWN_ROWS, body.position);

  return {
    group, solid, bodies,
    apply(snapshot, layers) {
      const rowOf = layers.map(layerRow);
      for (const key of snapshot.dropped) {
        drop(chunks.get(key.join()));
        chunks.delete(key.join());
      }
      for (const chunk of snapshot.chunks) {
        const id = chunk.key.join();
        drop(chunks.get(id));
        if (chunk.positions.length === 0) {
          chunks.delete(id);
          continue;
        }
        const mesh = solidMesh(rockGeometry(chunk, rowOf));
        mesh.userData.chunk = chunk;
        mesh.raycast = chunkRaycast(chunk);
        const { geometry } = mesh, all = chunk.planes.length;
        const forEye = () => geometry.setDrawRange(0, chunk.seen * 3);
        forEye();
        mesh.onBeforeShadow = () => geometry.setDrawRange(chunk.castsFrom * 3, (all - chunk.castsFrom) * 3);
        mesh.onAfterShadow = forEye;
        mesh.matrixAutoUpdate = false;
        chunks.set(id, mesh);
        solid.add(mesh);
      }
      const seen = new Set<number>();
      for (const body of snapshot.bodies) {
        seen.add(body.id);
        let mesh = bodies.get(body.id);
        if (!mesh || (body.mesh && mesh.userData.shape !== body.mesh) || mesh.userData.massKg !== body.massKg) {
          drop(mesh);
          mesh = solidMesh(bodyGeometry(body, rowOf));
          mesh.visible = false;
          loose.set(body.id, mesh.geometry);
          bodies.set(body.id, mesh);
          group.add(mesh);
        }
        mesh.userData = { body: body.id, heap: body.kind === 'heap', massKg: body.massKg, shape: body.mesh };
        mesh.position.fromArray(body.position);
        mesh.quaternion.fromArray(body.rotation);
        mesh.updateMatrix();
        loose.move(body.id, mesh.matrix);
      }
      for (const [id, mesh] of bodies) {
        if (seen.has(id)) continue;
        drop(mesh);
        loose.drop(id);
        bodies.delete(id);
      }
    },
    heap(stuff, massKg, seed) {
      const mesh = solidMesh(rockGeometry(heapBuffers({ [stuff]: massKg }, seed), OWN_ROWS));
      mesh.material = material.clone();
      (mesh.material as THREE.MeshStandardMaterial).onBeforeCompile = material.onBeforeCompile;
      (mesh.material as THREE.MeshStandardMaterial).customProgramCacheKey = material.customProgramCacheKey;
      return mesh;
    },
    seenFrom(place, flame) {
      for (const mesh of chunks.values()) {
        box.min.fromArray((mesh.userData.chunk as RockSnapshot['chunks'][number]).key).multiplyScalar(ROCK.chunkM);
        box.max.copy(box.min).addScalar(ROCK.chunkM);
        mesh.visible = place === 'mine' || box.max.x < SITE.bendX;
        mesh.castShadow = place !== 'mine' || box.distanceToPoint(flame) < SHADOWS_M;
      }
    },
    primer: () => new THREE.Group().add(solidMesh(nothing()), createLoose(material, nothing(), 1, 3).mesh),
  };
}
