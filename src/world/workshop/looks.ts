/**
 * How building stuff, timber and the found tools look. Each look has shapes and materials of its own, because whoever shows
 * it frees both; the textures are the room's and stay. Origin: middle of the underside. A tool with a handle has its head
 * along x and the handle toward +z, so that it lies on a floor and hangs on pegs alike.
 */
import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, TorusGeometry, Vector2, type BufferGeometry, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeapItem, Item, TimberItem } from '../../contracts/item';
import { STUFF } from '../../contracts/stuff';
import { bevelBox, boxUV, jitterGeometry, trs } from '../kit';
import { mulberry32, range } from '../rng';
import type { SmithyTextures } from '../textures';

type Surface = 'timber' | 'block' | 'iron' | 'leather' | 'hessian';
interface Heap {
  colour: number;
  surface: Surface;
  /** Size of a lump (m), and whether they are squared. */
  lumpM: number;
  square?: boolean;
}
const HEAPS: Readonly<Record<string, Heap>> = {
  fieldstone: { colour: 0xb9b2a6, surface: 'block', lumpM: 0.17 }, buildingStone: { colour: 0xf0e8d8, surface: 'block', lumpM: 0.24, square: true },
  limestone: { colour: 0xe6dcc8, surface: 'block', lumpM: 0.2 }, rubble: { colour: 0xa39c92, surface: 'block', lumpM: 0.09 },
  clay: { colour: 0xa08468, surface: 'hessian', lumpM: 0.13 }, sand: { colour: 0xd8c190, surface: 'hessian', lumpM: 0 },
  oldBrick: { colour: 0xb4684c, surface: 'hessian', lumpM: 0.17, square: true }, firebrick: { colour: 0xe8c89c, surface: 'hessian', lumpM: 0.19, square: true },
  rawBrick: { colour: 0x8f765e, surface: 'hessian', lumpM: 0.19, square: true }, quicklime: { colour: 0xf4f1ea, surface: 'block', lumpM: 0.08 },
  mortar: { colour: 0xddd8cc, surface: 'hessian', lumpM: 0 }, slate: { colour: 0x4e5a68, surface: 'block', lumpM: 0.26, square: true },
  charcoal: { colour: 0x24211f, surface: 'iron', lumpM: 0.07 },
};
const WOOD: Readonly<Record<string, number>> = { larch: 0xe8c79a, oak: 0xc9ab84, ash: 0xe9dcc0 };
const BARK = 0x8a7460, HANDLE = 0xd8bd94, IRON = 0x8b8682;

/** The textures are smoked and dark, so what is clean or new is brighter than white. */
const LIFT: Readonly<Record<Surface, number>> = { timber: 2, block: 1.5, iron: 1, leather: 2.1, hessian: 1.7 };

/** With its bark on. */
export const isRound = ({ form }: Pick<TimberItem, 'form'>): boolean => form === 'log' || form === 'pole';
export function timberShape(item: Readonly<TimberItem>): BufferGeometry {
  const { lengthM, widthM, thicknessM } = item, round = isRound(item);
  const g = round ? new CylinderGeometry(thicknessM * 0.54, thicknessM * 0.6, lengthM, 11).rotateZ(Math.PI / 2) : bevelBox(lengthM, thicknessM, widthM, Math.min(0.006, thicknessM / 5), 1);
  const flat = g.index ? g.toNonIndexed() : g;
  boxUV(flat, 0.55);
  return flat.translate(0, thicknessM * (round ? 0.58 : 0.5), 0);
}
/** Green wood is darker with its water. */
export const timberColour = (item: Readonly<TimberItem>): Color =>
  new Color(isRound(item) ? BARK : WOOD[item.wood] ?? WOOD.larch!).multiplyScalar(LIFT.timber * (1 - 0.3 * Math.min(1, item.moisture01)));

export function createItemLooks(textures: SmithyTextures) {
  const material = (surface: Surface, colour: number): MeshStandardMaterial => {
    const { map, normalMap, roughnessMap } = textures[surface];
    return new MeshStandardMaterial({ color: new Color(colour).multiplyScalar(colour === HEAPS.charcoal!.colour ? 1 : LIFT[surface]), map, normalMap, roughnessMap, metalness: surface === 'iron' && colour !== HEAPS.charcoal!.colour ? 0.7 : 0 });
  };
  /** Merges the pieces that share a surface: one draw call. */
  const piece = (group: Group, surface: Surface, colour: number, parts: { g: BufferGeometry; m?: Matrix4 }[]) => {
    const ready = parts.map(({ g, m }) => {
      const flat = g.index ? g.toNonIndexed() : g;
      boxUV(flat, 0.55);
      if (m) flat.applyMatrix4(m);
      return flat;
    });
    const mesh = new Mesh(mergeGeometries(ready), material(surface, colour));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };

  /** Split logs in two rows, bark and all: a pile with straight sides. */
  const cordwood = (group: Group, volume: number, rng: () => number) => {
    const r = 0.065, rows = volume > 0.12 ? 2 : 1, long = 0.56;
    const count = Math.max(1, Math.round((volume * 0.62) / (Math.PI * r * r * long * rows)));
    const wide = Math.max(1, Math.min(13, Math.ceil(Math.sqrt(count * 2.2))));
    const parts: { g: BufferGeometry; m: Matrix4 }[] = [];
    for (let row = 0; row < rows; row++) for (let i = 0; i < count; i++) {
      const layer = Math.floor(i / wide);
      const x = ((i % wide) - (wide - 1) / 2) * r * 2 + (layer % 2 ? r * 0.5 : 0);
      const split = new CylinderGeometry(r * range(rng, 0.8, 1.05), r, long, 6).rotateX(Math.PI / 2).rotateZ(rng() * 3);
      parts.push({ g: split, m: trs(x, r + layer * r * 1.75, (row - (rows - 1) / 2) * 0.6 + range(rng, -0.025, 0.025), 0, range(rng, -0.06, 0.06)) });
    }
    piece(group, 'timber', BARK, parts);
  };
  const heap = (item: HeapItem): Object3D | null => {
    const group = new Group();
    const volume = item.massKg / (STUFF[item.stuff]?.heapDensity ?? 1500), rng = mulberry32(item.id * 131 + 7);
    if (item.stuff === 'cordwood') {
      cordwood(group, volume, rng);
      return group;
    }
    const look = HEAPS[item.stuff];
    if (!look) return null;
    // A cone at the slope most loose stuff rests at, under a skin of its lumps.
    const r = Math.cbrt((3 * volume) / (Math.PI * 0.7)), h = 0.7 * r;
    const parts: { g: BufferGeometry; m: Matrix4 }[] = [{ g: jitterGeometry(new ConeGeometry(r, h, 14, 3), Math.min(0.03, r * 0.12), rng), m: trs(0, h / 2 - 0.005, 0) }];
    const size = Math.min(look.lumpM, r * 0.9);
    const lumps = size > 0 ? Math.min(60, Math.round((2.2 * r * r) / (size * size)) + 2) : 0;
    for (let i = 0; i < lumps; i++) {
      const out = r * Math.sqrt((i + 0.5) / lumps) * 0.95, a = i * 2.4 + rng(), y = Math.max(size * 0.25, (1 - out / r) * h);
      const g = look.square ? bevelBox(size * 1.25, size * 0.45, size * 0.75, size * 0.05, 1) : jitterGeometry(new IcosahedronGeometry(size / 2, 1), size * 0.12, rng);
      parts.push({ g, m: trs(Math.cos(a) * out, y, Math.sin(a) * out, range(rng, -0.4, 0.4), rng() * 3, range(rng, -0.4, 0.4)) });
    }
    piece(group, look.surface, look.colour, parts);
    return group;
  };
  const beam = (item: Readonly<TimberItem>): Object3D => {
    const wood = material('timber', BARK), mesh = new Mesh(timberShape(item), wood);
    wood.color.copy(timberColour(item));
    mesh.castShadow = mesh.receiveShadow = true;
    return new Group().add(mesh);
  };
  const handle = (length: number, r: number, from = 0.02) => ({ g: new CylinderGeometry(r, r * 1.12, length, 9).rotateX(Math.PI / 2), m: trs(0, 0.035, from + length / 2) });
  const thing = (name: string): Object3D | null => {
    const group = new Group();
    switch (name) {
      case 'basket': {
        const profile = [new Vector2(0.001, 0), new Vector2(0.15, 0), new Vector2(0.2, 0.18), new Vector2(0.225, 0.36), new Vector2(0.205, 0.36), new Vector2(0.18, 0.18), new Vector2(0.13, 0.02), new Vector2(0.001, 0.02)];
        const hoops = [0.05, 0.13, 0.21, 0.29, 0.35].map((y) => ({ g: new TorusGeometry(0.165 + 0.17 * y, 0.011, 5, 22).rotateX(Math.PI / 2), m: trs(0, y, 0) }));
        piece(group, 'hessian', 0xc99f66, [{ g: new LatheGeometry(profile, 20) }, ...hoops]);
        return group;
      }
      case 'axe':
        piece(group, 'timber', HANDLE, [handle(0.72, 0.016)]);
        piece(group, 'iron', IRON, [{ g: bevelBox(0.13, 0.04, 0.07, 0.006, 1), m: trs(0.02, 0.035, 0.03) }, { g: new CylinderGeometry(0.055, 0.075, 0.02, 4, 1).rotateY(Math.PI / 4), m: trs(0.1, 0.035, 0.03) }]);
        return group;
      case 'sledge':
        piece(group, 'timber', HANDLE, [handle(0.8, 0.018)]);
        piece(group, 'iron', IRON, [{ g: bevelBox(0.18, 0.066, 0.066, 0.01, 1), m: trs(0, 0.035, 0.03) }]);
        return group;
      case 'hammer':
        piece(group, 'timber', HANDLE, [handle(0.34, 0.014)]);
        piece(group, 'iron', IRON, [{ g: bevelBox(0.12, 0.042, 0.042, 0.006, 1), m: trs(0, 0.035, 0.03) }]);
        return group;
      case 'pryBar':
        piece(group, 'iron', IRON, [{ g: bevelBox(0.028, 0.028, 1.1, 0.004, 1), m: trs(0, 0.02, 0.5) }, { g: bevelBox(0.034, 0.014, 0.12, 0.003, 1), m: trs(0, 0.032, -0.08, -0.35) }]);
        return group;
      case 'woodSaw':
        piece(group, 'timber', HANDLE, [{ g: bevelBox(0.13, 0.025, 0.1, 0.01, 1), m: trs(0, 0.02, 0.62) }]);
        piece(group, 'iron', 0xb5b2ae, [{ g: new CylinderGeometry(0.045, 0.085, 0.62, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.025).rotateX(Math.PI / 2), m: trs(0, 0.016, 0.28) }]);
        return group;
      case 'oilPot':
        piece(group, 'iron', 0x6a6460, [{ g: new LatheGeometry([new Vector2(0.001, 0), new Vector2(0.15, 0), new Vector2(0.17, 0.03), new Vector2(0.174, 0.25), new Vector2(0.17, 0.5), new Vector2(0.155, 0.5), new Vector2(0.15, 0.05), new Vector2(0.001, 0.05)], 22) }]);
        return group;
      case 'temperPlate':
        piece(group, 'iron', 0x55504c, [{ g: new BoxGeometry(0.22, 0.025, 0.3), m: trs(0, 0.0125, 0) }]);
        return group;
      default: return null;
    }
  };

  return (item: Readonly<Item>): Object3D | null =>
    (item.kind === 'heap' ? heap(item) : item.kind === 'timber' ? beam(item) : item.kind === 'thing' ? thing(item.thing) : null);
}
