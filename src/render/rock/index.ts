/** Rock as the core reports it (track M, docs/02 §6.1): so far flat colours by layer. */
import * as THREE from 'three';
import type { RockBody, RockChunk, RockSnapshot } from '../../contracts/rock';

const COLOURS: Readonly<Record<string, number>> = { bog: 0x6b4a2c, shale: 0x4a4f57, limestone: 0x8e8778, ironstone: 0x6b3a33, hardRock: 0x4f5a52 };
type Buffers = Pick<RockChunk, 'positions' | 'normals' | 'ground'>;

export interface RockView {
  /** Moved into the scene the player is in. */
  readonly group: THREE.Group;
  /** Solid rock, for the reticle: a hit's `faceIndex` counts triangles of the chunk in `userData.chunk`. */
  readonly solid: THREE.Group;
  readonly bodies: ReadonlyMap<number, THREE.Mesh>;
  apply(snapshot: Pick<RockSnapshot, 'chunks' | 'dropped' | 'bodies'>, layers: readonly string[]): void;
}

export function createRockView(): RockView {
  const group = new THREE.Group();
  const solid = new THREE.Group();
  group.add(solid);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const chunks = new Map<string, THREE.Mesh>();
  const bodies = new Map<number, THREE.Mesh>();

  const geometry = ({ positions, normals, ground }: Buffers, layers: readonly string[]) => {
    const made = new THREE.BufferGeometry();
    made.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    made.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    const colours = new Float32Array(positions.length);
    const colour = new THREE.Color();
    for (let i = 0; i < positions.length / 3; i++) colour.set(COLOURS[layers[ground[i * 4]!]!] ?? 0x777777).toArray(colours, i * 3);
    made.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return made;
  };
  const drop = (mesh: THREE.Mesh | undefined) => {
    mesh?.removeFromParent();
    mesh?.geometry.dispose();
  };
  /** A body the core gives no shape for: a lump of its mass. */
  const lump = (body: RockBody) => {
    const r = Math.cbrt((3 * body.massKg) / (4 * Math.PI * 1600));
    const made = new THREE.IcosahedronGeometry(r, 0).toNonIndexed().translate(0, r * 0.7, 0);
    const colour = new THREE.Color('hematite' in body.kg ? COLOURS.ironstone : 'bogIron' in body.kg ? COLOURS.bog : COLOURS.limestone);
    made.setAttribute('color', new THREE.BufferAttribute(new Float32Array(made.getAttribute('position').count * 3).map((_, i) => colour.toArray()[i % 3]!), 3));
    return made;
  };

  return {
    group, solid, bodies,
    apply(snapshot, layers) {
      for (const key of snapshot.dropped) {
        drop(chunks.get(key.join()));
        chunks.delete(key.join());
      }
      for (const chunk of snapshot.chunks) {
        const id = chunk.key.join();
        drop(chunks.get(id));
        if (chunk.positions.length === 0) {
          chunks.delete(id);
          continue;
        }
        const mesh = new THREE.Mesh(geometry(chunk, layers), material);
        mesh.userData.chunk = chunk;
        mesh.receiveShadow = true;
        chunks.set(id, mesh);
        solid.add(mesh);
      }
      const seen = new Set<number>();
      for (const body of snapshot.bodies) {
        seen.add(body.id);
        let mesh = bodies.get(body.id);
        if (!mesh || (body.mesh && mesh.userData.shape !== body.mesh) || mesh.userData.massKg !== body.massKg) {
          drop(mesh);
          mesh = new THREE.Mesh(body.mesh ? geometry(body.mesh, layers) : lump(body), material);
          mesh.userData = { body: body.id, massKg: body.massKg, shape: body.mesh };
          bodies.set(body.id, mesh);
          group.add(mesh);
        }
        mesh.position.fromArray(body.position);
        mesh.quaternion.fromArray(body.rotation);
      }
      for (const [id, mesh] of bodies) {
        if (seen.has(id)) continue;
        drop(mesh);
        bodies.delete(id);
      }
    },
  };
}
