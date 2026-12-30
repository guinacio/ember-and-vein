/** A forged piece that is not in the forge: the bar itself, with its bends, its eyes and its holes, its handle, and its glow. */
import * as THREE from 'three';
import type { PieceItem } from '../../contracts/item';
import type { Handle } from '../../contracts/tool';
import { forge } from '../../forge';
import { cooled, hottestK } from '../../game/items/cooling';
import { createBilletView, drawnDamage } from '../../render';
import { drawnHoles, drawnShape } from '../barLook';

/** Cooler than this (K), nothing shows. */
const GLOWS_K = 650;
/** What is shorter casts no shadow that anyone would miss (m). */
const SMALL_M = 0.2;
const WOOD = 0x6b5236;
/** A pick's handle, and the grip on the tang of a blade (m). */
const SHAFT = { lengthM: 0.8, from: 0.016, to: 0.02, outM: 0.36 } as const;
const GRIP = { lengthM: 0.11, radiusM: 0.012 } as const;

const paints = new WeakMap<THREE.Object3D, (atH: number) => boolean>();
/** Paints the look of a bar as hot as the bar is at `atH`. Says whether that will change yet: never for anything else. */
export const paint = (look: THREE.Object3D, atH: number): boolean => paints.get(look)?.(atH) ?? false;

const eyes = new WeakMap<THREE.Object3D, number>();
/** How far along x from its origin the look of a bar has the eye that goes through it (m). Null: it has none. */
export const eyeOf = (look: THREE.Object3D): number | null => eyes.get(look) ?? null;

/** Along the bar from its tang (+x) for a tang, and square to it (+z) for an eye. The origin is where it holds the head. */
function handleMesh({ kind }: Handle): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.85 });
  if (kind === 'eye') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(SHAFT.from, SHAFT.to, SHAFT.lengthM, 8).rotateX(Math.PI / 2).translate(0, 0, SHAFT.outM), material);
    shaft.castShadow = shaft.receiveShadow = true;
    return shaft;
  }
  return new THREE.Mesh(new THREE.CylinderGeometry(GRIP.radiusM, GRIP.radiusM * 1.15, GRIP.lengthM, 8).rotateZ(Math.PI / 2).translate(GRIP.lengthM / 2, 0, 0), material);
}

/** It lies with its middle over the origin, or its eye when it has a handle, and touches the ground. */
export function pieceLook({ piece, rest, handle }: Readonly<PieceItem>): THREE.Object3D {
  const look = new THREE.Group();
  const buffers = forge.createMeshBuffers();
  forge.writeMesh(drawnShape(piece), buffers);
  const view = createBilletView(buffers);
  const { mesh } = view;
  const holes = drawnHoles(piece);
  view.setFinish(piece.surface.finish);
  view.setHoles(holes);
  mesh.receiveShadow = true;
  mesh.castShadow = handle?.kind !== 'eye' && forge.lengthM(piece.shape) > SMALL_M;
  look.add(mesh);
  const through = piece.eyes?.findIndex((one) => one.depth01 >= 1) ?? -1;
  const eyeX = through >= 0 ? holes[(piece.holes?.length ?? 0) + through]!.entry[0] : null;
  const onShaft = handle?.kind === 'eye' && eyeX !== null;
  // A head with a handle in it lies on its side, so that the handle lies too.
  if (onShaft) mesh.rotation.x = piece.eyes![through]!.axisRad;
  mesh.updateMatrix();
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
  const at = onShaft ? eyeX : (min.x + max.x) / 2;
  mesh.position.set(-at, -min.y, 0);
  if (eyeX !== null) eyes.set(look, eyeX - at);
  if (handle) {
    const wood = handleMesh(handle);
    wood.position.set(handle.kind === 'eye' ? 0 : min.x - at, -min.y, 0);
    look.add(wood);
  }
  const none = new Float32Array(rest.bar.crack.length);
  paints.set(look, (atH) => {
    const now = cooled(rest, atH), { surfaceK, scale01, crack, burn } = now.bar;
    view.setHeat(surfaceK, scale01, drawnDamage(crack, burn, none));
    return hottestK(now) > GLOWS_K;
  });
  paint(look, rest.atH);
  return look;
}
