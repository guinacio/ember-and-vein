/**
 * The Journey's own things in the smithy and the yard (track J, docs/06): the cot, the block where handles are made, the
 * letter on the hearth, the box on the yard's gate, and the stand inside it where a piece is tried.
 */
import * as THREE from 'three';
import type { FloorBox } from '../../contracts/world';
import { timber } from '../architecture';
import { alongSegment, bevelBox, StaticBatch, trs } from '../kit';
import { HEARTH } from '../layout';
import { TILES } from '../materials';
import { mulberry32 } from '../rng';
import { FRESH_STONE, NEW_LARCH, YARD_WOOD } from '../workshop/masonry';
import { roomOf } from '../workshop/room';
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
/** On the hearth's right front post, which is in the middle of the first look into the room. */
export const LETTER = { x: HEARTH.maxX - 0.06, y: 1.43, z: HEARTH.maxZ + 0.02 } as const;
/** In the front wall over the cot, two for each of the old smith's tools, which hang from them head up. */
export const NAILS = { x: [-1.2, -0.95, -0.68, -0.42, -0.2, 0], y: 1.8, z: 2.35 } as const;
/** Inside the gate, before the wall: it stands on the ground that is kept clear there, as what is laid down does. */
export const STAND = { x: GATE.x0 - 0.4, z: GATE.z + 0.85 } as const;
/** Where what comes in at the gate is laid down, one beside the other: first the row by the wall's end, then the nearer one. */
export const LAID: readonly { x: number; z: number }[] = [GATE.x1 + 0.35, GATE.x0 + 0.45].flatMap((x) => [0, 1, 2, 3, 4, 5].map((n) => ({ x, z: GATE.z + 0.45 + 0.45 * n })));

// ---- what is painted in plain colours: small things, and the cot, whose wood and cloth are one draw
const OAK = new THREE.MeshStandardMaterial({ color: 0x46341f, roughness: 0.92 });
const IRON = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.6, metalness: 0.6 });
const PAPER = new THREE.MeshStandardMaterial({ color: 0xdfd3ba, roughness: 1 });
const CLOTH = new THREE.MeshStandardMaterial({ color: 0x6d6250, roughness: 1 });
const OLD_PAPER = new THREE.MeshStandardMaterial({ color: 0xbfa97f, roughness: 1 });
const INK = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 1 });

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
function box(l: number, h: number, w: number, material: THREE.MeshStandardMaterial, x = 0, y = 0, z = 0): Part {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// ---- what is made of the room's own wood, stone and iron, as the yard is
/** Puts together one thing that moves as one. It is one draw for each stuff in it. */
type Make = (draw: (batch: StaticBatch) => void, casts?: boolean) => THREE.Group;
function makerOf(scene: THREE.Scene): Make {
  const { mats } = roomOf(scene), rng = mulberry32(61);
  return (draw, casts = true) => {
    const made = new THREE.Group(), batch = new StaticBatch(rng);
    for (const key of ['oak', 'timber', 'hearthStone', 'iron', 'hessian'] as const) batch.define(key, mats[key], TILES[key], { cast: casts, receive: true });
    draw(batch);
    batch.build(made);
    return made;
  };
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RUST = 0x6f6a66, CORD = 0x5a4a38, GREEN_BARK = new THREE.Color(1.5, 2.1, 0.8);
/** A round from `a` to `b`, with the grain along it. Its stuff is rolled round it in one sheet: laid on from six sides, as on a beam, the grain is drawn out where two sides meet. */
function round(batch: StaticBatch, key: 'oak' | 'timber' | 'iron', a: THREE.Vector3, b: THREE.Vector3, radius: number, radiusB = radius, tint: THREE.Color | number = YARD_WOOD): void {
  const lengthM = a.distanceTo(b), segments = 20, shape = new THREE.CylinderGeometry(radiusB, radius, lengthM, segments);
  const [along, across] = TILES[key], turns = (2 * Math.PI * radius) / across, whole = Math.round(turns) || turns;
  const uv = shape.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    // The side's points come first, then the two ends'.
    if (i < 2 * (segments + 1)) uv.setXY(i, (v * lengthM) / along, u * whole);
    else uv.setXY(i, (u * 2 * radius) / along, (v * 2 * radius) / across);
  }
  batch.add(key, shape.rotateZ(-Math.PI / 2), alongSegment(a, b), { tint, keepUV: true });
}
const post = (batch: StaticBatch, x: number, heightM: number, thickM: number) => timber(batch, 'oak', v3(x, 0, 0), v3(x, heightM, 0), thickM, thickM, { tint: YARD_WOOD });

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
function wedgeStand(make: Make): TrialStand & { node: THREE.Group } {
  const halves = [-1, 1].map((side) => {
    const half = make((batch) => batch.add('hearthStone', bevelBox(0.23, 0.32, 0.42, 0.006, 1), undefined, { tint: FRESH_STONE, vary: 0 }));
    half.position.set(side * 0.1155, 0.16, 0);
    return half;
  });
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
function hookStand(make: Make): TrialStand & { node: THREE.Group } {
  const branch = make((batch) => round(batch, 'timber', v3(-0.35, 0, 0), v3(0.35, 0, 0), 0.012, 0.012, GREEN_BARK));
  branch.position.set(0.1, 0.92, 0);
  const holds = holder(0.15, 0.96, 0.04);
  holds.rotation.y = Math.PI / 2;
  return {
    node: group(make((batch) => post(batch, -0.25, 0.95, 0.12)), branch, holds), holds,
    pose(moved, windup01) {
      holds.position.set(0.15, 0.965 - 0.024 * moved, 0.04 + 0.16 * windup01);
    },
    over: (passed) => void (branch.rotation.x = passed ? 0 : 0.1),
  };
}

function hingeStand(make: Make): TrialStand & { node: THREE.Group } {
  const hangsOn = make((batch) => {
    post(batch, -0.42, 1.05, 0.14);
    round(batch, 'iron', v3(-0.35, 0.72, 0.09), v3(-0.35, 0.88, 0.09), 0.007, 0.007, RUST);
  });
  const gate = make((batch) => {
    for (const y of [0.25, 0.45, 0.65]) timber(batch, 'timber', v3(0.05, y, 0), v3(0.67, y, 0), 0.035, 0.09, { tint: YARD_WOOD });
    for (const x of [0.09, 0.62]) timber(batch, 'timber', v3(x, 0.15, 0), v3(x, 0.75, 0), 0.08, 0.045, { tint: YARD_WOOD });
  });
  gate.position.set(-0.35, 0, 0.09);
  const holds = holder(0.13, 0.75, 0);
  gate.add(holds);
  return {
    node: group(hangsOn, gate), holds, pinX: -holds.position.x,
    pose: (moved) => void gate.rotation.set(0, -1.1 * moved, 0),
    over: (passed) => void (gate.rotation.z = passed ? 0 : -0.22),
  };
}

function springStand(make: Make): TrialStand & { node: THREE.Group } {
  const holds = holder(0.02, 0.74, 0);
  const pivot = holder(-0.12, 0, 0);
  const stump = make((batch) => {
    round(batch, 'oak', v3(-0.12, 0, 0), v3(-0.12, 0.66, 0), 0.2, 0.17);
    batch.add('iron', bevelBox(0.1, 0.07, 0.09, 0.004, 1), trs(-0.12, 0.7, 0), { tint: RUST });
    batch.add('iron', bevelBox(0.1, 0.05, 0.09, 0.004, 1), trs(-0.12, 0.79, 0), { tint: RUST });
  });
  pivot.position.y = 0.74;
  holds.position.set(0.14, 0, 0);
  pivot.add(holds);
  return {
    node: group(stump, pivot), holds,
    // The free end goes down by the bend; the piece itself is drawn as stiff.
    pose: (moved) => void (pivot.rotation.z = -moved),
    over() {},
  };
}

export function createJourneyProps(scene: THREE.Scene): JourneyProps {
  const all = new THREE.Group(), make = makerOf(scene);
  all.name = 'journey';
  const cot = makeCot();

  // A round of oak, with a stop on it for what is shaved.
  const block = make((batch) => {
    round(batch, 'oak', v3(0, 0, 0), v3(0, BLOCK.topY, 0), BLOCK.radius, BLOCK.radius * 0.92);
    timber(batch, 'oak', v3(-0.13, BLOCK.topY + 0.05, -0.12), v3(-0.13, BLOCK.topY + 0.05, 0.12), 0.05, 0.1, { tint: YARD_WOOD });
  });
  block.position.set(BLOCK.x, 0, BLOCK.z);
  const stick = make((batch) => round(batch, 'timber', v3(0, -0.35, 0), v3(0, 0.35, 0), 0.017, 0.015, NEW_LARCH));
  stick.rotation.x = Math.PI / 2 - 0.12;
  stick.position.set(0.02, BLOCK.topY + 0.05, 0);
  stick.visible = false;
  block.add(stick);

  const lines = [0.13, 0.12, 0.135, 0.07, 0.13, 0.115, 0.09].map((wide, i) => box(wide, 0.004, 0.001, INK, (wide - 0.135) / 2, 0.065 - 0.021 * i, 0.002));
  const letter = still([box(0.17, 0.23, 0.004, OLD_PAPER), box(0.014, 0.014, 0.02, IRON, 0, 0.095, 0.01), ...lines], false);
  letter.position.set(LETTER.x, LETTER.y, LETTER.z);
  letter.rotation.z = 0.04;

  const nails = still(NAILS.x.flatMap((x) => [-0.03, 0.03].map((aside) => box(0.008, 0.008, 0.1, IRON, x + aside, NAILS.y, NAILS.z))), false);

  const { x0, x1, z } = GATE, wide = x1 - x0;
  // Sewn up in sacking, with a cord round it each way.
  const parcel = make((batch) => {
    batch.add('hessian', bevelBox(0.34, 0.16, 0.22, 0.022, 3), trs(0, 0.08, 0));
    batch.add('hessian', bevelBox(0.35, 0.17, 0.011, 0.004, 1), trs(0, 0.08, 0.012), { tint: CORD, vary: 0 });
    batch.add('hessian', bevelBox(0.011, 0.17, 0.23, 0.004, 1), trs(-0.03, 0.08, 0), { tint: CORD, vary: 0 });
  }, false);
  parcel.position.set(x0 + 0.42, 0, z + 0.3);
  // The posts and the rails are the yard's own (`world/yard`): the reticle rests on the space they fill.
  const target = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.2, 1.3, 0.16).translate(x0 + wide / 2, 0.65, z), new THREE.MeshBasicMaterial({ visible: false }));
  const gate = make((batch) => {
    batch.add('timber', bevelBox(0.3, 0.22, 0.24, 0.006, 1), trs(x0, 1.36, z + 0.02), { tint: YARD_WOOD });
    batch.add('timber', bevelBox(0.36, 0.03, 0.3, 0.006, 1), trs(x0, 1.485, z + 0.02), { tint: YARD_WOOD });
  }, false).add(parcel, target);
  parcel.name = 'parcel';
  parcel.visible = false;

  const stands = { alden: wedgeStand(make), mara: hookStand(make), miller: hingeStand(make), corin: springStand(make) };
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
