/**
 * The old adit between the hillside and the bend (`SITE.adit`). Both scenes build it, exactly alike, so that walking
 * round the bend changes the scene unseen. It is the lead's: neither the yard nor the mine changes it alone. Walls of the
 * smithy's fieldstone, timber sets, and boards over the caps: two draws.
 */
import * as THREE from 'three';
import { SITE } from '../contracts/site';
import { nearFlame, underRock } from '../render';
import { timber } from './architecture';
import { StaticBatch } from './kit';
import { ROOM } from './layout';
import { TILES } from './materials';
import { mulberry32 } from './rng';
import { smithyTextures, type TextureSet } from './textures';

const SET_EVERY_M = 1.5;
/** The boards behind the caps, which hold the small stuff up. */
const BOARDS = 8, BOARD_M = 0.025;
/** Trodden in, and never washed. */
const FLOOR = 0x8d7a64;
/** What is seen between the boards: no light comes there. */
const BEHIND = 0x0c0a09;

function old({ map, normalMap, roughnessMap }: TextureSet, color: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, color, vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => void (shader.fragmentShader = underRock(nearFlame(shader.fragmentShader)));
  material.customProgramCacheKey = () => 'adit';
  return material;
}

export function buildAdit(): THREE.Group {
  const { line, widthM, heightM, floorY, linedToX } = SITE.adit;
  const group = new THREE.Group();
  group.name = 'adit';
  const whole = line.map(([x, z]) => new THREE.Vector2(x, z)), path = whole.filter(({ x }) => x <= linedToX);
  /** Corners of the floor to the left and right of each point, mitred where the line turns. */
  const sides = path.map((p, i) => {
    const before = i > 0 ? p.clone().sub(path[i - 1]!).normalize() : null;
    const after = i < whole.length - 1 ? whole[i + 1]!.clone().sub(p).normalize() : null;
    const along = (before ?? after!).clone().add(after ?? before!).normalize();
    const reach = widthM / 2 / Math.max(0.5, along.dot(before ?? after!));
    return [p.clone().add(new THREE.Vector2(along.y, -along.x).multiplyScalar(reach)), p.clone().add(new THREE.Vector2(-along.y, along.x).multiplyScalar(reach))] as const;
  });
  const textures = smithyTextures(ROOM), batch = new StaticBatch(mulberry32(1287));
  // Shadows fall on it. It throws none: solid hill lies behind it.
  batch.define('stone', old(textures.stone, 0x8f8a82), TILES.stone, { cast: false, receive: true });
  batch.define('timber', old(textures.timber, 0xb5a898), TILES.timber, { cast: false, receive: true });
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  const quad = (tint: number, ...[a, b, c, d]: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]) =>
    batch.add('stone', new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]), undefined, { tint, vary: 0 });
  const top = floorY + heightM;
  for (let i = 1; i < path.length; i++) {
    const [l0, r0] = sides[i - 1]!, [l1, r1] = sides[i]!;
    quad(FLOOR, at(l0, floorY), at(r0, floorY), at(r1, floorY), at(l1, floorY));
    quad(BEHIND, at(l0, top), at(l1, top), at(r1, top), at(r0, top));
    quad(0xffffff, at(l0, floorY), at(l1, floorY), at(l1, top), at(l0, top));
    quad(0xffffff, at(r0, floorY), at(r0, top), at(r1, top), at(r1, floorY));
    // Boards along the roof, cut to the turn at both ends as the walls are.
    for (let n = 0; n < BOARDS; n++) {
      const across = (n + 0.5) / BOARDS, y = top - BOARD_M / 2;
      timber(batch, 'timber', at(l0.clone().lerp(r0, across), y), at(l1.clone().lerp(r1, across), y), widthM / BOARDS - 0.008, BOARD_M, { r: 0.004 });
    }
    // The timber sets, so that the depth can be read.
    const from = path[i - 1]!, leg = path[i]!.clone().sub(from), along = leg.clone().normalize(), aside = new THREE.Vector2(-along.y, along.x);
    for (let s = SET_EVERY_M / 2; s < leg.length(); s += SET_EVERY_M) {
      const middle = from.clone().addScaledVector(along, s), to = (side: number, inM: number, y: number) => at(middle.clone().addScaledVector(aside, side * (widthM / 2 - inM)), y);
      const capY = top - BOARD_M - 0.07;
      for (const side of [-1, 1]) timber(batch, 'timber', to(side, 0.08, floorY), to(side, 0.08, capY - 0.07), 0.14, 0.14);
      timber(batch, 'timber', to(-1, 0.005, capY), to(1, 0.005, capY), 0.14, 0.14);
    }
  }
  batch.build(group);
  return group;
}
