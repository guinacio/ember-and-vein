/**
 * All loose rock in one draw call (docs/07 §11): after a roof fall fifty pieces lie about, and each of them throws a shadow.
 * What is off screen, or outside a shadow, is still left out piece by piece.
 */
import * as THREE from 'three';

export interface Loose {
  readonly mesh: THREE.BatchedMesh;
  /** A new piece, or a new shape for it. The geometry is copied. */
  set(id: number, geometry: THREE.BufferGeometry): void;
  move(id: number, at: THREE.Matrix4): void;
  drop(id: number): void;
}

const PIECES = 48, CORNERS = 24_000;

export function createLoose(material: THREE.Material, first: THREE.BufferGeometry, pieces: number = PIECES, corners: number = CORNERS): Loose {
  const mesh = new THREE.BatchedMesh(pieces, corners, 0, material);
  mesh.name = 'rock:loose';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.sortObjects = false;
  // Never picked itself: the reticle finds the pieces by their own shapes.
  mesh.raycast = () => {};
  const placed = new Map<number, { geometry: number; instance: number }>();
  let mostPieces = pieces, mostCorners = corners;
  // One piece that shows nothing is always there: with none at all a batch has no shader to make.
  mesh.addInstance(mesh.addGeometry(first));
  mesh.visible = false;

  /** Room for one more piece of so many corners: what the gone ones left first, then more. */
  const makeRoom = (more: number) => {
    if (mesh.instanceCount >= mostPieces) mesh.setInstanceCount((mostPieces *= 2));
    if (mesh.unusedVertexCount >= more) return;
    mesh.optimize();
    while (mesh.unusedVertexCount < more) mesh.setGeometrySize((mostCorners = Math.ceil(mostCorners * 1.6)), 0);
  };
  const drop = (id: number) => {
    const old = placed.get(id);
    if (old) mesh.deleteGeometry(old.geometry);
    placed.delete(id);
    mesh.visible = placed.size > 0;
  };
  return {
    mesh, drop,
    set(id, geometry) {
      drop(id);
      makeRoom(geometry.getAttribute('position').count);
      const shape = mesh.addGeometry(geometry);
      placed.set(id, { geometry: shape, instance: mesh.addInstance(shape) });
      mesh.visible = true;
    },
    move(id, at) {
      const one = placed.get(id);
      if (one) mesh.setMatrixAt(one.instance, at);
    },
  };
}
