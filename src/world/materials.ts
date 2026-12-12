/** Material palette for the smithy (doc 02 §2.3). All static surfaces get the painterly patch. */
import { Color, DoubleSide, MeshStandardMaterial, Vector2, type Texture } from 'three';
import { patchSurfaceMaterial, type SurfaceUniforms } from '../render';
import type { SmithyTextures, TextureSet } from './textures';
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
  stone: [STONE_TILE_M, STONE_TILE_M],
  hearthStone: [STONE_TILE_M * 0.5, STONE_TILE_M * 0.5],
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
    stone: std(tex.stone, { normalScale: 1.2 }),
    hearthStone: std(tex.stone, { color: 0xb8b0a4, normalScale: 1.4 }),
    hood: std(tex.stone, { color: 0x6e645c, normalScale: 0.8 }),
    slate: std(tex.stone, { color: 0x4a5562, roughness: 0.9 }),
    floor: std(tex.floor, { normalScale: 1.2 }),
    timber: std(tex.timber, { color: 0xd8d0c8, normalScale: 1 }),
    oak: std(tex.timber, { color: 0xd2bca4, normalScale: 1.2 }),
    iron: std(tex.iron, { roughness: 1, metalness: 0.78, normalScale: 0.55, envMapIntensity: 1.3 }),
    anvilFace: std(tex.iron, { color: 0xb4b2b0, roughness: 0.55, metalness: 0.95, normalScale: 0.3 }),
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
      normalScale: new Vector2(0.25, 0.25),
      envMapIntensity: 1.6,
    }),
    ground: std(tex.ground, { normalScale: 1 }),
  };
  m.hood.side = DoubleSide;
  m.leather.side = DoubleSide;
  // The hood's soot is strongest; walls and timber get it around the hearth; metals barely.
  const soot: Partial<Record<keyof SmithyMaterials, number>> = {
    stone: 1,
    hearthStone: 0.6,
    hood: 1,
    timber: 0.9,
    oak: 0.6,
    floor: 0.0,
    slate: 0.5,
  };
  for (const key of Object.keys(m) as (keyof SmithyMaterials)[]) {
    if (key === 'water' || key === 'ground') continue;
    patchSurfaceMaterial(m[key], uniforms, {
      soot: soot[key] ?? 0,
      ao: key !== 'floor',
      bounce: key === 'iron' || key === 'anvilFace' ? 0.6 : 1,
    });
  }
  return m;
}

export function setRepeat(t: Texture, u: number, v: number): void {
  t.repeat.set(u, v);
}
