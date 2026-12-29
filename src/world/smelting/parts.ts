/** Shapes and stuffs the smelting yard is built of: clay, earth, stones, coals. All procedural. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blackbodyRGB, type RGB } from '../../render';
import { jitterGeometry } from '../kit';
import { mulberry32, type Rng } from '../rng';

const rgb: RGB = { r: 0, g: 0, b: 0 };
/** Makes a material glow as something this hot does. Allocates nothing. */
export function glow(material: THREE.MeshStandardMaterial, kelvin: number, share = 1): void {
  blackbodyRGB(kelvin, rgb);
  material.emissive.setRGB(rgb.r * share, rgb.g * share, rgb.b * share);
}

/** Paints each corner a little lighter or darker, so that no surface is one flat colour. */
export function mottle(geometry: THREE.BufferGeometry, rng: Rng, by = 0.18): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const seed = rng() * 100;
  const colour = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const n = Math.sin(x * 23 + seed) * Math.sin(y * 19 + seed * 2) * Math.sin(z * 21 + seed * 3) + 0.5 * Math.sin(x * 61 + y * 47 + z * 53);
    colour.fill(1 + by * n, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return geometry;
}
/** Rough stuff that can also glow: brighter where it is bare, darker in its hollows and toward its edges. */
export function matt(color: number, roughness = 0.95, metalness = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb * vColor.rgb * (0.4 + 0.6 * abs(dot(normal, normalize(vViewPosition))));');
  };
  material.customProgramCacheKey = () => 'smelt:matt';
  return material;
}

export function mesh(parts: THREE.BufferGeometry | THREE.BufferGeometry[], material: THREE.Material, rng: Rng, by?: number): THREE.Mesh {
  const list = [parts].flat().map((part) => {
    const plain = part.index ? part.toNonIndexed() : part;
    for (const name of Object.keys(plain.attributes)) if (name !== 'position' && name !== 'normal') plain.deleteAttribute(name);
    return plain;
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
    stones.push(placed(lump(size * (0.85 + 0.3 * rng()), rng), Math.sin(angle) * radius, size * 0.55, Math.cos(angle) * radius, rng() * 6, 0.75));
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
  mortar: { colour: 0xb9b2a2, lumpM: 0.03, rough: 1 },
  scrap: { colour: 0x4a4541, lumpM: 0.045, rough: 0.7, metal: 0.4 },
  firebrick: { colour: 0xa8683f, lumpM: 0.22, rough: 0.95, brick: true },
  rawBrick: { colour: 0x7b6552, lumpM: 0.22, rough: 1, brick: true },
};
/** A heap with its pieces showing: a cone of the right size, and lumps all over it. Null: not one of ours. */
export function heapLook(stuff: string, volumeM3: number, size01 = 0.5): THREE.Object3D | null {
  const kind = HEAPS[stuff];
  if (!kind) return null;
  const rng = mulberry32(stuff.length * 97 + 5);
  const r = Math.cbrt((3 * volumeM3) / (Math.PI * 0.7)), h = 0.7 * r;
  const parts: THREE.BufferGeometry[] = [];
  if (kind.brick) {
    // Stacked crosswise, four to a course.
    const count = Math.max(1, Math.round(volumeM3 / 0.0023));
    for (let i = 0; i < Math.min(count, 60); i++) {
      const course = Math.floor(i / 4), along = (i % 4) - 1.5, turned = course % 2 === 1;
      parts.push(placed(new THREE.BoxGeometry(0.22, 0.064, 0.105), turned ? along * 0.115 : 0, 0.033 + course * 0.066, turned ? 0 : along * 0.115, turned ? Math.PI / 2 : 0));
    }
  } else {
    parts.push(new THREE.ConeGeometry(r * 0.95, h * 0.95, 14, 2).translate(0, h * 0.475, 0));
    // A great heap is drawn with larger pieces, or it would take thousands.
    const piece = Math.max(kind.lumpM * (0.4 + 1.2 * size01), r * 0.1);
    const count = Math.min(80, Math.ceil((2.2 * r * r) / (piece * piece)));
    for (let i = 0; i < count; i++) {
      const out = Math.sqrt((i + 0.5) / count), angle = i * 2.4;
      parts.push(placed(lump(piece * (0.7 + 0.5 * rng()), rng, 0, 0.3), Math.sin(angle) * out * r, h * (1 - out) + piece * 0.2, Math.cos(angle) * out * r, rng() * 6));
    }
  }
  const group = new THREE.Group();
  group.add(mesh(parts, matt(kind.colour, kind.rough, kind.metal ?? 0), rng, 0.3));
  return group;
}
