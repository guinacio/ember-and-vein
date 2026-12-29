/**
 * The Journey's own things in the smithy and the yard (track J, docs/06): the cot, the block where handles are made, the
 * letter by the door, the box on the yard's gate, and the stand inside it where a piece is tried.
 */
import * as THREE from 'three';
import type { FloorBox } from '../../contracts/world';
import { GATE } from '../yard';
import { still } from './merge';

export type TrialId = 'alden' | 'mara' | 'miller' | 'corin';

export interface TrialStand {
  /** The piece on trial is put into this, its middle at the origin and its length along x. */
  readonly holds: THREE.Object3D;
  /** Where along x of `holds` a pin stands, for a piece that hangs by its eye and goes out along x from there (m). */
  readonly pinX?: number;
  /** Moves the scene: how far the wedge is in, the cut has gone, the gate has swung or the spring is bent. */
  pose(moved: number, windup01: number): void;
  /** It ended: the stone falls apart, the gate comes down. */
  over(passed: boolean): void;
}

export interface JourneyProps {
  readonly cot: THREE.Object3D;
  readonly block: THREE.Object3D;
  /** Where the work lies on the block. */
  readonly blockTop: THREE.Vector3;
  /** The wood being shaped on the block, as thick as `size` of what fits; null takes it away. */
  stick(size: number | null): void;
  readonly letter: THREE.Object3D;
  /** The box on the gate's post, and the gate itself to aim at. */
  readonly gate: THREE.Object3D;
  /** A parcel lies at the gate. */
  parcel(there: boolean): void;
  /** Shows one stand and hides the others; null hides all. */
  stand(id: TrialId | null): TrialStand | null;
  readonly standCamera: { position: THREE.Vector3; target: THREE.Vector3 };
  readonly blockCamera: { position: THREE.Vector3; target: THREE.Vector3 };
}

/** Under the front wall: against the west one the grindstone will stand again. */
export const COT = { minX: -1.38, maxX: 0.05, minZ: 1.68, maxZ: 2.36, topY: 0.42 } as const;
export const BLOCK = { x: -2.7, z: 0.02, radius: 0.2, topY: 0.55 } as const;
/** What of it stands on the smithy's floor. */
export const STANDING: readonly FloorBox[] = [COT, { minX: BLOCK.x - BLOCK.radius, maxX: BLOCK.x + BLOCK.radius, minZ: BLOCK.z - BLOCK.radius, maxZ: BLOCK.z + BLOCK.radius }];
/** Beside the door, and the stretch of the wall it takes. */
export const LETTER = { x: 0.36, y: 1.5, z: 2.375, wall: { minX: 0.24, maxX: 0.48, minZ: 2.2, maxZ: 2.5, minY: 1.35, maxY: 1.65 } } as const;
/** In the front wall over the cot, two for each of the old smith's tools, which hang from them head up. */
export const NAILS = { x: [-1.2, -0.95, -0.68, -0.42, -0.2, 0], y: 1.8, z: 2.35 } as const;
/** Inside the gate, before the wall: it stands on the ground that is kept clear there, as what is laid down does. */
export const STAND = { x: GATE.x0 - 0.4, z: GATE.z + 0.85 } as const;
/** Where what comes in at the gate is laid down, one beside the other: first the row by the wall's end, then the nearer one. */
export const LAID: readonly { x: number; z: number }[] = [GATE.x1 + 0.35, GATE.x0 + 0.45].flatMap((x) => [0, 1, 2, 3, 4, 5].map((n) => ({ x, z: GATE.z + 0.45 + 0.45 * n })));

const wood = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
const OAK = wood(0x46341f), LARCH = wood(0x7a6040), STONE = new THREE.MeshStandardMaterial({ color: 0x9a917f, roughness: 0.95 });
const IRON = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.6, metalness: 0.6 });
const PAPER = new THREE.MeshStandardMaterial({ color: 0xdfd3ba, roughness: 1 });
const CLOTH = new THREE.MeshStandardMaterial({ color: 0x6d6250, roughness: 1 });

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
function box(l: number, h: number, w: number, material: THREE.MeshStandardMaterial, x = 0, y = 0, z = 0): Part {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
function rod(radius: number, length: number, material: THREE.MeshStandardMaterial, topRadius = radius): Part {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(topRadius, radius, length, 12), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
const group = (...parts: THREE.Object3D[]): THREE.Group => new THREE.Group().add(...parts);
const holder = (x: number, y: number, z: number, roll = 0) => {
  const at = new THREE.Group();
  at.position.set(x, y, z);
  at.rotation.z = roll;
  return at;
};

function makeCot(): THREE.Group {
  const [l, w] = [COT.maxX - COT.minX, COT.maxZ - COT.minZ];
  const parts = [box(l, 0.06, w, OAK, 0, 0.3, 0), box(l - 0.08, 0.09, w - 0.06, CLOTH, 0, 0.375, 0), box(0.3, 0.07, w - 0.16, PAPER, -l / 2 + 0.2, 0.45, 0)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(box(0.07, 0.3, 0.07, OAK, x * (l / 2 - 0.05), 0.15, z * (w / 2 - 0.05)));
  const cot = still(parts);
  cot.position.set((COT.minX + COT.maxX) / 2, 0, (COT.minZ + COT.maxZ) / 2);
  return cot;
}

/** The limestone block, already drilled, in the two halves it will part into. */
function wedgeStand(): TrialStand & { node: THREE.Group } {
  const halves = [-1, 1].map((side) => box(0.23, 0.32, 0.42, STONE, side * 0.1155, 0.16, 0));
  const holds = holder(0, 0.42, 0, -Math.PI / 2);
  return {
    node: group(...halves, holds), holds,
    pose: (moved) => void (holds.position.y = 0.42 - 0.07 * moved),
    over(passed) {
      halves.forEach((half, i) => {
        half.position.x = (i ? 1 : -1) * (passed ? 0.19 : 0.1155);
        half.rotation.z = passed ? (i ? -0.12 : 0.12) : 0;
      });
    },
  };
}

/** A green branch in the crook of a post. */
function hookStand(): TrialStand & { node: THREE.Group } {
  const branch = rod(0.012, 0.7, wood(0x6d7a4a));
  branch.rotation.z = Math.PI / 2;
  branch.position.set(0.1, 0.92, 0);
  const holds = holder(0.15, 0.96, 0.04);
  holds.rotation.y = Math.PI / 2;
  return {
    node: group(box(0.12, 0.95, 0.12, OAK, -0.25, 0.475, 0), branch, holds), holds,
    pose(moved, windup01) {
      holds.position.set(0.15, 0.965 - 0.024 * moved, 0.04 + 0.16 * windup01);
    },
    over: (passed) => void (branch.rotation.x = passed ? 0 : 0.1),
  };
}

function hingeStand(): TrialStand & { node: THREE.Group } {
  const pin = rod(0.007, 0.16, IRON);
  pin.position.set(-0.35, 0.8, 0.09);
  const gate = group(...[0.25, 0.45, 0.65].map((y) => box(0.62, 0.09, 0.035, LARCH, 0.36, y, 0)), box(0.08, 0.6, 0.045, LARCH, 0.09, 0.45, 0), box(0.08, 0.6, 0.045, LARCH, 0.62, 0.45, 0));
  gate.position.set(-0.35, 0, 0.09);
  const holds = holder(0.13, 0.75, 0);
  gate.add(holds);
  return {
    node: group(box(0.14, 1.05, 0.14, OAK, -0.42, 0.525, 0), pin, gate), holds, pinX: -holds.position.x,
    pose: (moved) => void gate.rotation.set(0, -1.1 * moved, 0),
    over: (passed) => void (gate.rotation.z = passed ? 0 : -0.22),
  };
}

function springStand(): TrialStand & { node: THREE.Group } {
  const holds = holder(0.02, 0.74, 0);
  const pivot = holder(-0.12, 0, 0);
  const stump = rod(0.2, 0.66, OAK, 0.17);
  stump.position.set(-0.12, 0.33, 0);
  pivot.position.y = 0.74;
  holds.position.set(0.14, 0, 0);
  pivot.add(holds);
  return {
    node: group(stump, box(0.1, 0.07, 0.09, IRON, -0.12, 0.7, 0), box(0.1, 0.05, 0.09, IRON, -0.12, 0.79, 0), pivot), holds,
    // The free end goes down by the bend; the piece itself is drawn as stiff.
    pose: (moved) => void (pivot.rotation.z = -moved),
    over() {},
  };
}

export function createJourneyProps(scene: THREE.Scene): JourneyProps {
  const all = new THREE.Group();
  all.name = 'journey';
  const cot = makeCot();

  const round = rod(BLOCK.radius, BLOCK.topY, OAK, BLOCK.radius * 0.92);
  round.position.y = BLOCK.topY / 2;
  const block = still([round, box(0.05, 0.1, 0.24, IRON, -0.13, BLOCK.topY + 0.05, 0)]);
  block.position.set(BLOCK.x, 0, BLOCK.z);
  const stick = rod(0.017, 0.7, LARCH, 0.015);
  stick.rotation.x = Math.PI / 2 - 0.12;
  stick.position.set(0.02, BLOCK.topY + 0.05, 0);
  stick.visible = false;
  block.add(stick);

  const letter = still([box(0.17, 0.23, 0.004, PAPER), box(0.014, 0.014, 0.02, IRON, 0, 0.09, -0.01)], false);
  letter.position.set(LETTER.x, LETTER.y, LETTER.z);
  letter.rotation.z = 0.04;

  const nails = still(NAILS.x.flatMap((x) => [-0.03, 0.03].map((aside) => box(0.008, 0.008, 0.1, IRON, x + aside, NAILS.y, NAILS.z))), false);

  const { x0, x1, z } = GATE, wide = x1 - x0;
  const parcel = box(0.34, 0.16, 0.22, CLOTH, x0 + 0.42, 0.08, z + 0.3);
  // The posts and the rails are the yard's own (`world/yard`): the reticle rests on the space they fill.
  const target = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.2, 1.3, 0.16).translate(x0 + wide / 2, 0.65, z), new THREE.MeshBasicMaterial({ visible: false }));
  const gate = still([box(0.3, 0.22, 0.24, LARCH, x0, 1.36, z + 0.02), box(0.36, 0.03, 0.3, OAK, x0, 1.485, z + 0.02)], false).add(parcel, target);
  parcel.name = 'parcel';
  parcel.visible = false;

  const stands = { alden: wedgeStand(), mara: hookStand(), miller: hingeStand(), corin: springStand() };
  for (const { node } of Object.values(stands)) {
    node.position.set(STAND.x, 0, STAND.z);
    // Its face is toward the yard, and the wall behind it.
    node.rotation.y = Math.PI;
    node.visible = false;
    all.add(node);
  }
  all.add(cot, block, letter, nails, gate);
  scene.add(all);

  return {
    cot, block, letter, gate,
    blockTop: new THREE.Vector3(BLOCK.x, BLOCK.topY, BLOCK.z),
    stick(size) {
      stick.visible = size !== null;
      if (size !== null) stick.scale.set(size, 1, size);
    },
    parcel: (there) => void (parcel.visible = there),
    stand(id) {
      for (const [key, { node }] of Object.entries(stands)) node.visible = key === id;
      return id && stands[id];
    },
    standCamera: { position: new THREE.Vector3(STAND.x - 0.4, 1.2, STAND.z + 0.95), target: new THREE.Vector3(STAND.x, 0.52, STAND.z) },
    blockCamera: { position: new THREE.Vector3(BLOCK.x + 0.75, 1.3, BLOCK.z + 0.1), target: new THREE.Vector3(BLOCK.x, BLOCK.topY, BLOCK.z) },
  };
}
