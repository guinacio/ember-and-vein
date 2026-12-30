/** Things that stand where the player puts them, each a small batch of its own. Origin: middle of the foot, back toward -z. */
import { BoxGeometry, CylinderGeometry, Group, MeshStandardMaterial, Vector3, type Color, type Mesh } from 'three';
import { alongSegment, bevelBox, trs } from '../kit';
import { TILES, type SmithyMaterials } from '../materials';
import { mulberry32 } from '../rng';
import { NEW_LARCH, NEW_OAK } from './masonry';
import { PartBatch } from './parts';

const LARCH = NEW_LARCH, OAK = NEW_OAK, IRON = 0x6f6a66;
const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

type Draw = (batch: PartBatch) => void;
const plank = (batch: PartBatch, w: number, h: number, d: number, x: number, y: number, z: number, tint: Color = LARCH, rx = 0, ry = 0, rz = 0) =>
  batch.add('timber', bevelBox(w, h, d, Math.min(0.006, Math.min(w, h, d) / 4), 1), trs(x, y, z, rx, ry, rz), { tint, vary: 0.12 });
const rod = (batch: PartBatch, key: 'iron' | 'timber', a: Vector3, b: Vector3, r: number, tint: Color | number) =>
  batch.add(key, new CylinderGeometry(r, r, a.distanceTo(b), 7).rotateZ(Math.PI / 2), alongSegment(a, b), { tint });

const bin = (w: number, d: number, h: number): Draw => (batch) => {
  const rows = Math.round(h / 0.15), board = h / rows;
  for (let i = 0; i < rows; i++) {
    const y = board * (i + 0.5);
    for (const s of [-1, 1]) {
      plank(batch, w, board - 0.006, 0.025, 0, y, s * (d / 2 - 0.0125));
      plank(batch, 0.025, board - 0.006, d - 0.05, s * (w / 2 - 0.0125), y, 0);
    }
  }
  plank(batch, w - 0.05, 0.025, d - 0.05, 0, 0.02, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) plank(batch, 0.045, h + 0.03, 0.045, sx * (w / 2 - 0.05), h / 2, sz * (d / 2 - 0.05), OAK);
};

/** By build and step. */
const PIECES: Readonly<Record<string, readonly Draw[]>> = {
  dryingRack: [
    (b) => {
      for (const x of [-0.8, 0.8]) for (const z of [-0.31, 0.31]) plank(b, 0.08, 1.2, 0.08, x, 0.6, z);
      for (const x of [-0.8, 0.8]) for (const y of [0.28, 0.58, 0.88]) plank(b, 0.05, 0.06, 0.62, x, y, 0);
    },
    (b) => [-1, 1].forEach((s) => plank(b, 2.1, 0.025, 0.42, 0, 1.27, s * 0.19, LARCH, s * 0.35)),
  ],
  barRack: [
    (b) => {
      for (const x of [-0.38, 0.38]) {
        plank(b, 0.08, 1.1, 0.08, x, 0.55, -0.12, OAK);
        plank(b, 0.08, 0.07, 0.34, x, 0.035, 0, OAK);
      }
      plank(b, 0.7, 0.06, 0.05, 0, 0.2, -0.12, OAK);
    },
    (b) => {
      for (const x of [-0.38, 0.38]) for (const y of [0.4, 0.68, 0.96]) {
        rod(b, 'iron', v3(x, y, -0.1), v3(x, y, 0.15), 0.011, IRON);
        rod(b, 'iron', v3(x, y, 0.15), v3(x, y + 0.04, 0.16), 0.011, IRON);
      }
    },
  ],
  toolRack: [(b) => {
    plank(b, 1.2, 0.14, 0.03, 0, 0.1, -0.045, OAK);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) rod(b, 'timber', v3(-0.48 + 0.24 * i + s * 0.035, 0.07, -0.04), v3(-0.48 + 0.24 * i + s * 0.035, 0.085, 0.06), 0.009, 0xb8a690);
  }],
  shelf: [(b) => {
    plank(b, 1.2, 0.03, 0.24, 0, 0.01, 0);
    for (const x of [-0.42, 0.42]) {
      b.add('iron', new BoxGeometry(0.03, 0.2, 0.008), trs(x, -0.1, -0.126), { tint: IRON });
      b.add('iron', new BoxGeometry(0.03, 0.008, 0.2), trs(x, -0.009, -0.03), { tint: IRON });
      rod(b, 'iron', v3(x, -0.17, -0.12), v3(x, -0.012, 0.05), 0.007, IRON);
    }
  }],
  oreBin: [bin(0.8, 0.6, 0.55)],
  bunker: [bin(0.9, 0.7, 0.7)],
  // The barrow goes toward -z, as a player at yaw 0 does. The wheel touches the ground at z = -0.75.
  barrow: [
    (b) => {
      for (const s of [-1, 1]) {
        b.add('timber', bevelBox(1.55, 0.05, 0.045, 0.006, 1), alongSegment(v3(s * 0.1, 0.24, -0.8), v3(s * 0.29, 0.52, 0.7)), { tint: LARCH });
        plank(b, 0.045, 0.46, 0.05, s * 0.23, 0.22, 0.2, LARCH, 0.12);
        plank(b, 0.022, 0.24, 0.72, s * 0.3, 0.52, -0.12, LARCH, -0.12, 0, -s * 0.28);
      }
      plank(b, 0.5, 0.022, 0.74, 0, 0.4, -0.12, LARCH, -0.16);
      plank(b, 0.6, 0.26, 0.022, 0, 0.47, -0.5, LARCH, -0.35);
      plank(b, 0.6, 0.2, 0.022, 0, 0.56, 0.26, LARCH, 0.1);
    },
    (b) => {
      b.add('oak', new CylinderGeometry(0.21, 0.21, 0.05, 20).rotateZ(Math.PI / 2), trs(0, 0.21, -0.75), { tint: OAK });
      b.add('iron', new CylinderGeometry(0.215, 0.215, 0.03, 20, 1, true).rotateZ(Math.PI / 2), trs(0, 0.21, -0.75), { tint: IRON });
      rod(b, 'iron', v3(-0.13, 0.21, -0.75), v3(0.13, 0.21, -0.75), 0.012, IRON);
    },
  ],
};

/** What furniture is made of. */
export type FurnitureMats = Pick<SmithyMaterials, 'timber' | 'oak' | 'iron'>;
/** The same, faint. Kept as long as the workshop stands: their shader would else be compiled again for every piece. */
export function faintOf({ timber, oak, iron }: FurnitureMats): FurnitureMats {
  const faint = ({ map, color, metalness }: MeshStandardMaterial) =>
    new MeshStandardMaterial({ map, color, metalness, vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false });
  return { timber: faint(timber), oak: faint(oak), iron: faint(iron) };
}

export interface Furniture {
  group: Group;
  /** Shows this many of its steps. */
  show(steps: number): void;
  dispose(): void;
}

export function createFurniture(build: string, mats: FurnitureMats, cast = true): Furniture {
  const group = new Group();
  group.name = `workshop:${build}`;
  const batch = new PartBatch(mulberry32(build.length * 977));
  // Pegs, brackets and the tyre are thin, or lie on wood that throws the shadow.
  for (const key of ['timber', 'oak', 'iron'] as const) batch.define(key, mats[key], TILES[key], { cast: cast && key !== 'iron', receive: true });
  const pieces = PIECES[build] ?? [];
  pieces.forEach((draw, i) => batch.part(String(i), () => draw(batch)));
  const meshes: Mesh[] = batch.build(group);
  return {
    group,
    show: (steps) => pieces.forEach((_, i) => batch.parts.show(String(i), i < steps)),
    dispose() {
      group.removeFromParent();
      for (const mesh of meshes) mesh.geometry.dispose();
    },
  };
}
