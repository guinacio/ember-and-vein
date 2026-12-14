/** Material palette for the smithy (doc 02 §2.3). All static surfaces get the painterly patch. */
import { Color, DoubleSide, MeshStandardMaterial, Vector2, Vector3, type Texture } from 'three';
import { patchSurfaceMaterial, type SurfaceUniforms } from '../render';
import type { SmithyTextures, TextureSet } from './textures';
import { TUB } from './layout';
import { STONE_TILE_M, TIMBER_TILE_M } from './textures';

export interface SmithyMaterials {
  stone: MeshStandardMaterial;
  hearthStone: MeshStandardMaterial;
  hood: MeshStandardMaterial;
  slate: MeshStandardMaterial;
  floor: MeshStandardMaterial;
  timber: MeshStandardMaterial;
  oak: MeshStandardMaterial;
  iron: MeshStandardMaterial;
  anvilFace: MeshStandardMaterial;
  leather: MeshStandardMaterial;
  hessian: MeshStandardMaterial;
  clay: MeshStandardMaterial;
  charcoal: MeshStandardMaterial;
  ash: MeshStandardMaterial;
  water: MeshStandardMaterial;
  ground: MeshStandardMaterial;
}

/** Tile sizes (metres) the batch uses for box-projected UVs, per material key. */
export const TILES: Record<keyof SmithyMaterials, [number, number]> = {
  stone: [2.19, 2.52],
  hearthStone: [.69, .69],
  hood: [STONE_TILE_M, STONE_TILE_M],
  slate: [STONE_TILE_M * 0.6, STONE_TILE_M * 0.6],
  floor: [1, 1],
  timber: [TIMBER_TILE_M.u, TIMBER_TILE_M.v],
  oak: [TIMBER_TILE_M.u * 0.6, TIMBER_TILE_M.v * 0.6],
  iron: [0.35, 0.35],
  anvilFace: [0.4, 0.4],
  leather: [0.5, 0.5],
  hessian: [0.35, 0.35],
  clay: [0.4, 0.4],
  charcoal: [0.3, 0.3],
  ash: [0.6, 0.6],
  water: [1, 1],
  ground: [4, 4],
};

function std(
  set: TextureSet | null,
  params: { color?: number; roughness?: number; metalness?: number; normalScale?: number; envMapIntensity?: number },
): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    color: new Color(params.color ?? 0xffffff),
    roughness: params.roughness ?? 1,
    metalness: params.metalness ?? 0,
    vertexColors: true,
    envMapIntensity: params.envMapIntensity ?? 1,
  });
  if (set) {
    m.map = set.map;
    m.normalMap = set.normalMap;
    m.normalScale = new Vector2(params.normalScale ?? 1, params.normalScale ?? 1);
    m.roughnessMap = set.roughnessMap;
  }
  return m;
}

export function createMaterials(tex: SmithyTextures, uniforms: SurfaceUniforms): SmithyMaterials {
  const m: SmithyMaterials = {
    stone: std(tex.stone, { color: 0xe6e7e5, normalScale: 1.15 }),
    hearthStone: std(tex.block, { color: 0xf8f5ee, normalScale: .83 }),
    hood: std(tex.block, { color: 0xcac1bb, normalScale: 0.8 }),
    slate: std(tex.block, { color: 0x4a5562, roughness: 0.9 }),
    floor: std(tex.floor, { normalScale: .85 }),
    timber: std(tex.timber, { color: 0xe9e4de, normalScale: 1 }),
    oak: std(tex.timber, { color: 0xeee9e2, normalScale: 1.15 }),
    iron: std(tex.iron, { roughness: 1, metalness: 0.69, normalScale: 0.59, envMapIntensity: 1.02 }),
    anvilFace: std(tex.iron, { color: 0xe2e4e6, roughness: 0.69, metalness: 0.84, normalScale: 0.64 }),
    leather: std(tex.leather, { normalScale: 1.5 }),
    hessian: std(tex.hessian, { normalScale: 1.2 }),
    clay: std(tex.leather, { color: 0xc0a090, normalScale: 0.4 }),
    charcoal: std(tex.iron, { color: 0x403c3c, roughness: 1, metalness: 0, normalScale: 1.5 }),
    ash: std(tex.hessian, { color: 0x9a9590, roughness: 1, normalScale: 0.6 }),
    water: new MeshStandardMaterial({
      color: new Color(0x1c2a30),
      roughness: 0.08,
      metalness: 0.0,
      normalMap: tex.water,
      normalScale: new Vector2(0.09, 0.09),
      envMapIntensity: .68,
    }),
    ground: std(tex.ground, { normalScale: 1 }),
  };
  m.hood.side = DoubleSide;
  m.leather.side = DoubleSide;
  // The hood's soot is strongest; walls and timber get it around the hearth; metals barely.
  const soot: Partial<Record<keyof SmithyMaterials, number>> = {
    stone: .99,
    hearthStone: 0.6,
    hood: .7,
    timber: 0.9,
    oak: 0.6,
    floor: 0.0,
    slate: 0.5,
  };
  for (const key of Object.keys(m) as (keyof SmithyMaterials)[]) {
    if (key === 'water' || key === 'ground') continue;
    patchSurfaceMaterial(m[key], uniforms, {
      slate: key === 'floor' ? tex.slate : undefined,
      tubRim: key === 'timber' || key === 'iron' ? new Vector3(TUB.x, TUB.height, TUB.z) : undefined,
      capstone: key === 'hearthStone' ? tex.stone.map : undefined,
      roofLight: key === 'floor' || key === 'oak' || key === 'timber',
      edgeWear: key === 'anvilFace' || key === 'iron',
      reflectBar: key === 'anvilFace',
      wallTile: key === 'stone' ? TILES.stone : undefined,
      heatHaze: key === 'stone' || key === 'hood',
      soot: soot[key] ?? 0,
      ao: key !== 'floor',
      bounce: key === 'iron' || key === 'anvilFace' ? 0.6 : 1,
    });
  }
  return m;
}

/**
 * docs/18 G4: the grindstone trough's water, its own material. The tub's (`water`) is scrolled and roughened by the
 * quench's boil and carries the tub's ripple and reflection patch (world/water.ts), so a trough sharing it shimmered
 * with the tub and glinted like sparks at the wheel. This one is still, murky with swarf and rough, unpatched, and
 * takes its own copy of the ripple texture so the tub's scrolling leaves it alone.
 */
export function createTroughWater(tubWater: MeshStandardMaterial): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    color: new Color(0x2a2b27),
    roughness: 0.62,
    metalness: 0,
    normalMap: tubWater.normalMap ? tubWater.normalMap.clone() : null,
    normalScale: new Vector2(0.03, 0.03),
    envMapIntensity: 0.3,
  });
  m.name = 'bench:grindstone:troughWater';
  return m;
}

export function setRepeat(t: Texture, u: number, v: number): void {
  t.repeat.set(u, v);
}
