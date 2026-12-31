/** Shapes and stuffs the smelting yard is built of: clay, earth, stones, coals. All procedural. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blackbodyRGB, type RGB } from '../../render';
import { ROOM } from '../layout';
import { smithyTextures } from '../textures';
import { boxUV, jitterGeometry } from '../kit';
import { mulberry32, type Rng } from '../rng';

const rgb: RGB = { r: 0, g: 0, b: 0 };
/** Makes a material glow as something this hot does. Allocates nothing. */
export function glow(material: THREE.MeshStandardMaterial, kelvin: number, share = 1): void {
  blackbodyRGB(kelvin, rgb);
  material.emissive.setRGB(rgb.r * share, rgb.g * share, rgb.b * share);
}

/** Paints each corner a little lighter or darker, so that no surface is one flat colour. What `tint` painted stays under it. */
export function mottle(geometry: THREE.BufferGeometry, rng: Rng, by = 0.18): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const seed = rng() * 100;
  const colour = (geometry.getAttribute('color')?.array as Float32Array | undefined) ?? new Float32Array(position.count * 3).fill(1);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const n = Math.sin(x * 23 + seed) * Math.sin(y * 19 + seed * 2) * Math.sin(z * 21 + seed * 3) + 0.5 * Math.sin(x * 61 + y * 47 + z * 53);
    for (let k = i * 3; k < i * 3 + 3; k++) colour[k]! *= 1 + by * n;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return geometry;
}
/** Rough stuff that can also glow: brighter where it is bare, darker in its hollows and toward its edges. */
export function matt(color: number, roughness = 0.95, metalness = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    if (material.map) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      `vec3 pigment = texture2D(map, vMapUv).rgb;
       diffuseColor.rgb *= clamp(.36 + 4.9 * dot(pigment, vec3(.4, .45, .15)), .4, 2.25);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb * vColor.rgb * (0.4 + 0.6 * abs(dot(normal, normalize(vViewPosition))));');
  };
  material.customProgramCacheKey = () => 'smelt:matt';
  return material;
}

/** Keep the colours (including wet clay) and the heat shader. Only borrow small-scale relief from the smithy. */
export function dressed<T extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>(
  part: T, grain: 'block' | 'timber' | 'leather', tile: number, bumps = 0.65,
): T {
  const m = part.material, surface = smithyTextures(ROOM)[grain];
  if (!part.geometry.hasAttribute('uv')) boxUV(part.geometry, tile, grain === 'timber' ? tile * 0.3 : tile);
  m.map = surface.map;
  m.normalMap = surface.normalMap;
  m.normalScale.setScalar(bumps);
  m.roughnessMap = surface.roughnessMap;
  return part;
}

/** The skins have already been expanded to triangles. Wrap around Y without interpolating across the back seam. */
export function wrapSkin(part: THREE.Mesh, end: number, turns: number, heightM: number, dome = false) {
  const p = part.geometry.getAttribute('position'), uv = part.geometry.getAttribute('uv');
  for (let i = 0; i < end; i += 3) {
    const start = Math.atan2(p.getX(i), p.getZ(i));
    for (let k = i; k < i + 3; k++) {
      const x = p.getX(k), z = p.getZ(k), y = p.getY(k);
      const r = Math.hypot(x, z), angle = r < 1e-6 ? start : Math.atan2(x, z);
      const turn = (angle - start) / (Math.PI * 2);
      uv.setXY(k, turns * (angle / (Math.PI * 2) - Math.round(turn)), (y - r * (dome ? 0.74 : 0.36)) / heightM);
    }
  }
}

const paint = (geometry: THREE.BufferGeometry, { r, g, b }: RGB) => {
  const colour = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colour.length; i += 3) colour.set([r, g, b], i);
  return geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
};
/** Something of another colour, to go into one mesh with things of this material: every mesh is a draw, and one more for each light that casts. */
export function tint<G extends THREE.BufferGeometry | THREE.BufferGeometry[]>(parts: G, colour: number, { color: own }: THREE.MeshStandardMaterial): G {
  const { r, g, b } = new THREE.Color(colour);
  [parts].flat().forEach((part) => paint(part, { r: r / own.r, g: g / own.g, b: b / own.b }));
  return parts;
}
/** Where each part ends in the mesh made of them (corners), so that a draw range can show a run of them. */
export function endsOf(parts: readonly THREE.BufferGeometry[]): number[] {
  let end = 0;
  return parts.map((part) => (end += (part.index ?? part.getAttribute('position')).count));
}

export function mesh<M extends THREE.Material>(parts: THREE.BufferGeometry | THREE.BufferGeometry[], material: M, rng: Rng, by?: number) {
  const list = [parts].flat().map((part) => {
    const plain = part.index ? part.toNonIndexed() : part;
    for (const name of Object.keys(plain.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color') plain.deleteAttribute(name);
    return plain.getAttribute('color') ? plain : paint(plain, { r: 1, g: 1, b: 1 });
  });
  const made = new THREE.Mesh(mottle(list.length === 1 ? list[0]! : mergeGeometries(list), rng, by), material);
  made.castShadow = made.receiveShadow = true;
  return made;
}

/** Something inside or lying flat on another thing: its shadow would not be seen, and costs a second drawing of it. */
export function inner<T extends THREE.Mesh>(part: T): T {
  part.castShadow = false;
  return part;
}

/** A rough lump about this big, sitting anywhere. */
export function lump(radius: number, rng: Rng, detail = 1, rough = 0.18): THREE.BufferGeometry {
  return jitterGeometry(new THREE.IcosahedronGeometry(radius, detail), radius * rough, rng);
}
export function placed(geometry: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, squash = 1): THREE.BufferGeometry {
  return geometry.scale(1, squash, 1).rotateY(ry).translate(x, y, z);
}
/** A ring of field stones, laid. */
export function stoneRing(radius: number, count: number, size: number, rng: Rng, gap?: (angle: number) => boolean): THREE.BufferGeometry[] {
  const stones: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    if (gap?.(angle)) continue;
    stones.push(placed(lump(size * (0.85 + 0.3 * rng()), rng, i % 2, 0.23).scale(1.18, 1, 0.94), Math.sin(angle) * radius, size * 0.55, Math.cos(angle) * radius, rng() * 6, 0.75));
  }
  return stones;
}

/** A box nobody sees and the reticle rests on. They share one shape and one material, so none is ever freed. */
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
export function target(width: number, height: number, depth: number, y = height / 2): THREE.Mesh {
  const box = new THREE.Mesh(CUBE, UNSEEN);
  box.scale.set(width, height, depth);
  box.position.y = y;
  return box;
}

/** How each loose stuff of the smelter's lies in a heap. `lumpM`: size of its pieces. */
const HEAPS: Readonly<Record<string, { colour: number; lumpM: number; rough: number; metal?: number; brick?: boolean }>> = {
  charcoal: { colour: 0x1a1816, lumpM: 0.045, rough: 0.7 },
  brands: { colour: 0x33281e, lumpM: 0.06, rough: 0.9 },
  slag: { colour: 0x2a2b2e, lumpM: 0.055, rough: 0.35, metal: 0.25 },
  bogIron: { colour: 0x7a4a26, lumpM: 0.05, rough: 0.95 },
  hematite: { colour: 0x6a3230, lumpM: 0.05, rough: 0.75, metal: 0.15 },
  magnetite: { colour: 0x22262c, lumpM: 0.05, rough: 0.55, metal: 0.35 },
  quicklime: { colour: 0xd8d4c8, lumpM: 0.05, rough: 1 },
  scrap: { colour: 0x4a4541, lumpM: 0.045, rough: 0.7, metal: 0.4 },
  firebrick: { colour: 0xa8683f, lumpM: 0.22, rough: 0.95, brick: true },
  rawBrick: { colour: 0x7b6552, lumpM: 0.22, rough: 1, brick: true },
};
/** The shadow of a smaller heap than this is not worth drawing it twice more (m). */
export const CASTS_R_M = 0.4;
const shapes = new Map<string, THREE.BufferGeometry>();
/** One shape for each stuff and `size` of it, however often its heaps change. */
function shapeOf(stuff: string, size: number, parts: (rng: Rng) => THREE.BufferGeometry[]): THREE.BufferGeometry {
  const key = `${stuff} ${size}`;
  let shape = shapes.get(key);
  if (!shape) {
    const rng = mulberry32(stuff.length * 97 + 5);
    shape = mesh(parts(rng), UNSEEN, rng, 0.3).geometry;
    // Whoever frees one heap's look must not free what the others are drawn with.
    shape.dispose = () => {};
    shapes.set(key, shape);
  }
  return shape;
}
/** Bricks stacked crosswise, four to a course. */
const stack = (count: number) => () => Array.from({ length: count }, (_, i) => {
  const course = Math.floor(i / 4), along = (i % 4) - 1.5, turned = course % 2 === 1;
  return placed(new THREE.BoxGeometry(0.22, 0.064, 0.105), turned ? along * 0.115 : 0, 0.033 + course * 0.066, turned ? 0 : along * 0.115, turned ? Math.PI / 2 : 0);
});
/** A cone this wide with lumps of this size all over it (m). */
const cone = (r: number, lumpM: number) => (rng: Rng) => {
  const h = 0.7 * r, count = Math.min(80, Math.ceil((2.2 * r * r) / (lumpM * lumpM)));
  return [new THREE.ConeGeometry(r * 0.95, h * 0.95, 14, 2).translate(0, h * 0.475, 0), ...Array.from({ length: count }, (_, i) => {
    const out = Math.sqrt((i + 0.5) / count), angle = i * 2.4;
    return placed(lump(lumpM * (0.7 + 0.5 * rng()), rng, 0, 0.3), Math.sin(angle) * out * r, h * (1 - out) + lumpM * 0.2, Math.cos(angle) * out * r, rng() * 6);
  })];
};
/** A heap with its pieces showing. Null: not one of ours. */
export function heapLook(stuff: string, volumeM3: number, size01 = 0.5): THREE.Object3D | null {
  const kind = HEAPS[stuff];
  if (!kind) return null;
  const { lumpM } = kind, r = Math.cbrt((3 * volumeM3) / (Math.PI * 0.7));
  const heap = new THREE.Mesh(undefined, matt(kind.colour, kind.rough, kind.metal ?? 0));
  if (kind.brick) {
    const count = Math.min(60, Math.max(1, Math.round(volumeM3 / 0.0023)));
    heap.geometry = shapeOf(stuff, count, stack(count));
  } else {
    // How large its pieces are against the heap, in steps of a tenth: between them it is the same shape, scaled. A great
    // heap is drawn with larger pieces, or it would take thousands.
    const step = Math.max(0, Math.round(Math.log((lumpM * (0.4 + 1.2 * size01)) / (0.1 * r)) / Math.log(1.1)));
    const builtR = lumpM / (0.1 * 1.1 ** step);
    heap.geometry = shapeOf(stuff, step, cone(builtR, lumpM));
    heap.scale.setScalar(r / builtR);
  }
  dressed(heap, 'block', kind.brick ? 0.46 : 0.28);
  heap.receiveShadow = true;
  heap.castShadow = r > CASTS_R_M;
  return new THREE.Group().add(heap);
}
