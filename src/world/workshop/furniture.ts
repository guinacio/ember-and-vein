/** Things that stand where the player puts them, each a small batch of its own. Origin: middle of the foot, back toward -z. */
import { BoxGeometry, CylinderGeometry, Group, Matrix4, MeshStandardMaterial, Vector3, type Color, type Mesh } from 'three';
import { alongSegment, bevelBox, trs } from '../kit';
import { TILES, type SmithyMaterials } from '../materials';
import { mulberry32 } from '../rng';
import { NEW_LARCH, NEW_OAK } from './masonry';
import { PartBatch } from './parts';

const LARCH = NEW_LARCH, OAK = NEW_OAK, IRON = 0x6f6a66;
const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

type Draw = (batch: PartBatch) => void;
const plank = (batch: PartBatch, w: number, h: number, d: number, x: number, y: number, z: number, tint: Color = LARCH, rx = 0, ry = 0, rz = 0) => {
  // Lay out along local X first so the grain follows the long edge through every rotation.
  const alongY = h > w && h > d, alongZ = d > w && d >= h;
  const g = bevelBox(Math.max(w, h, d), alongY ? w : h, alongZ ? w : d, Math.min(0.006, Math.min(w, h, d) / 4), 1);
  const m = trs(x, y, z, rx, ry, rz);
  if (alongY) m.multiply(new Matrix4().makeRotationZ(Math.PI / 2));
  if (alongZ) m.multiply(new Matrix4().makeRotationY(Math.PI / 2));
  batch.add('timber', g, m, { tint, vary: 0.13 });
};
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
  for (const s of [-1, 1]) for (const side of [-1, 1]) {
    const x = s * (w / 2 - 0.047), z = side * (d / 2 - 0.047);
    plank(batch, 0.044, h + 0.025, 0.044, x, h / 2, z, OAK);
    plank(batch, 0.052, h - 0.012, 0.016, x, h / 2, side * (d / 2 + 0.007), OAK);
    for (let i = 0; i < rows; i++) {
      const y = board * (i + 0.5);
      rod(batch, 'timber', v3(x, y, side * d / 2), v3(x, y, side * (d / 2 + 0.018)), 0.009, 0x78593f);
      rod(batch, 'timber', v3(s * (w / 2 - 0.01), y, z), v3(s * (w / 2 + 0.004), y, z), 0.009, 0x78593f);
    }
  }
};

/** By build and step. */
const PIECES: Readonly<Record<string, readonly Draw[]>> = {
  dryingRack: [
    (b) => {
      for (const x of [-0.8, 0.8]) {
        for (const z of [-0.31, 0.31]) {
          plank(b, 0.08, 1.2, 0.08, x, 0.6, z);
          for (const y of [0.28, 0.58, 0.88]) {
            rod(b, 'timber', v3(x - 0.047, y, z), v3(x + 0.047, y, z), 0.012, 0x85664b);
          }
        }
        for (const y of [0.28, 0.58, 0.88, 1.15]) plank(b, 0.05, 0.06, 0.71, x, y, 0, OAK);
        plank(b, 0.068, 0.19, 0.064, x, 1.23, 0, OAK);
        for (const s of [-1, 1]) plank(b, 0.054, 0.06, 0.43, x, 1.224, s * 0.195, OAK, s * 0.35);
      }
      for (const z of [-0.31, 0.31]) {
        plank(b, 1.71, 0.072, 0.054, 0, 1.12, z, OAK);
        for (const s of [-1, 1]) plank(b, 0.36, 0.054, 0.05, s * 0.68, 1.006, z, OAK, 0, 0, -s * 0.76);
      }
    },
    (b) => {
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const d = 0.068 + 0.133 * i;
        plank(b, 2.1 - i * 0.012, 0.029, 0.151, 0, 1.342 - 0.37 * d, s * d, LARCH, s * 0.35);
      }
      plank(b, 2.1, 0.037, 0.073, 0, 1.363, 0, OAK);
    },
  ],
  barRack: [
    (b) => {
      for (const x of [-0.38, 0.38]) {
        plank(b, 0.24, 0.05, 0.047, x, 0.135, -0.021, OAK, 0, Math.PI / 2, -0.84);
        rod(b, 'timber', v3(x - 0.046, 0.2, -0.12), v3(x + 0.046, 0.2, -0.12), 0.013, 0x765942);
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
