/** What the smelter's hands hold and what lies on the stone: a hammer over the work, and the pieces of a broken lump. */
import * as THREE from 'three';
import { mulberry32 } from '../rng';
import { bevelBox } from '../kit';
import { lump, matt, mesh } from './parts';

export interface WorkHammer {
  /** Over a point, raised by `angleRad`, from the player's right hand (`yaw`: where they look), so the work stays in sight. */
  show(at: THREE.Vector3, angleRad: number, yaw: number): void;
  hide(): void;
}
export function createWorkHammer(scene: THREE.Object3D): WorkHammer {
  const rng = mulberry32(107), group = new THREE.Group(), arm = new THREE.Group();
  // The head's face is at the origin; the handle runs back toward the player.
  arm.add(mesh(bevelBox(0.045, 0.11, 0.045, 0.006).translate(0, 0.055, -0.36), matt(0x4b4946, 0.5, 0.7), rng));
  arm.add(mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.42, 8).rotateX(Math.PI / 2).translate(0, 0.06, -0.17), matt(0x7a5a3a), rng));
  group.add(arm);
  group.visible = false;
  scene.add(group);
  return {
    show(at, angleRad, looks) {
      const yaw = looks + 0.95;
      group.visible = true;
      // Turns about the hand, 0.36 m behind the face.
      group.position.set(at.x + Math.sin(yaw) * 0.36, at.y, at.z + Math.cos(yaw) * 0.36);
      group.rotation.y = yaw;
      arm.rotation.x = angleRad;
    },
    hide: () => void (group.visible = false),
  };
}

export interface StonePiece { id: number; is: 'lump' | 'ore' | 'pale' | 'brass' | 'dust'; massKg: number }
const TINT = { pale: 0xb9b2a0, brass: 0xc2a24a } as const;
const ORE: Readonly<Record<string, number>> = { bogIron: 0x7a4a26, hematite: 0x6a3230, magnetite: 0x22262c };
/** The pieces on the stone, each its own object, so the reticle can tell them apart. Shapes and stuffs are shared. */
export function createStonePieces(parent: THREE.Object3D, topM: number) {
  const rng = mulberry32(109);
  const shapes = Array.from({ length: 4 }, () => mesh(lump(1, rng, 1, 0.35), matt(0), rng, 0.3).geometry);
  const skins = {
    lump: matt(0), ore: matt(0), pale: matt(TINT.pale), brass: matt(TINT.brass, 0.35, 0.8), dust: matt(0),
  };
  const group = new THREE.Group();
  parent.add(group);
  return {
    group,
    show(pieces: readonly StonePiece[], stuff: string) {
      for (const is of ['lump', 'ore', 'dust'] as const) skins[is].color.setHex(ORE[stuff] ?? 0x6b6358);
      group.clear();
      for (const { id, is, massKg } of pieces) {
        const piece = new THREE.Mesh(shapes[id % shapes.length], skins[is]);
        // Small bits are drawn larger than they are, or nobody could pick them out.
        const r = Math.max(is === 'dust' ? 0.05 : 0.026, Math.cbrt((3 * massKg) / (4 * Math.PI * 3600)));
        piece.scale.set(r, is === 'dust' ? r * 0.2 : r * 0.8, r);
        // The lumps lie in the middle and what they broke into round them, so that a bit never hides a lump.
        const a = id * 2.4, at = is === 'lump' ? id * 2.1 : a, out = is === 'lump' ? 0.1 : 0.24 + 0.1 * ((id * 0.618) % 1);
        piece.position.set(Math.sin(at) * out * 1.3, topM + piece.scale.y * 0.7, Math.cos(at) * out * 0.75);
        piece.rotation.y = a;
        piece.castShadow = piece.receiveShadow = true;
        piece.userData = { piece: id };
        group.add(piece);
      }
    },
  };
}
/** A run of slag before the furnace: bright, then crusting over. */
export function createSlagRun(parent: THREE.Object3D, at: readonly [number, number, number]) {
  const rng = mulberry32(113), skin = matt(0x26272a, 0.35, 0.2);
  const run = mesh([lump(0.17, rng, 2, 0.2).scale(1, 0.12, 1.5), lump(0.07, rng, 1, 0.2).scale(0.8, 0.25, 2.4).translate(0, 0.01, 0.24)], skin, rng);
  run.position.set(...at);
  run.visible = false;
  parent.add(run);
  return { object: run, skin };
}
