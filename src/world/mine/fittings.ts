/**
 * What has been put into the rock, drawn from what the core reports (docs/07 §11: repeated props are instanced): timber
 * sets and props, drill holes, feathers and wedges, and wood stacked for a fire. One draw call for each kind of part.
 */
import * as THREE from 'three';
import type { PlaceId } from '../../contracts/place';
import type { RockHole, RockSnapshot, Vec3 } from '../../contracts/rock';
import { SITE } from '../../contracts/site';
import { createTimberMaterial } from '../../render/rock';
import { IRON, joined, standard, WORN_IRON } from './build';

const MOST = { posts: 48, holes: 40, logs: 72 } as const;
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
/** How far a wedge stands out of its hole when it is just set, and when it is driven home (m). */
const WEDGE_OUT_M = [0.085, 0.022] as const;
export const wedgeOutM = (load01: number): number => WEDGE_OUT_M[0] + (WEDGE_OUT_M[1] - WEDGE_OUT_M[0]) * Math.min(1, load01);

/** Timber stands a metre long along y; the shader needs to know how it lies in the tree. */
function timberShape(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.setAttribute('rest', geometry.getAttribute('position'));
  return geometry;
}

type Prop = RockSnapshot['props'][number];
/**
 * The feet of a prop's posts: one, or two across the way that a set stands over. A set faces along its yaw, as a person
 * does (`Stance`), so at yaw 0 its cap lies along x.
 */
export function feetOf({ at: [x, , z], yaw, kind, widthM, thicknessM }: Pick<Prop, 'at' | 'yaw' | 'kind' | 'widthM' | 'thicknessM'>): { x: number; z: number }[] {
  const out = (widthM - thicknessM) / 2;
  return (kind === 'set' ? [-out, out] : [0]).map((far) => ({ x: x + Math.cos(yaw) * far, z: z - Math.sin(yaw) * far }));
}

/** Wedged holes no farther apart than this part the rock together (m). */
const LINE_M = 1.1;
/** The mouth of the wedged hole nearest to this one, if they are in one line. */
function nextInLine(mouth: Vec3, holes: readonly RockHole[]): Vec3 | null {
  const away = ({ at }: RockHole) => Math.hypot(at[0] - mouth[0], at[1] - mouth[1], at[2] - mouth[2]);
  const others = holes.filter((one) => one.wedge && away(one) > 1e-3 && away(one) < LINE_M);
  return others.length ? others.reduce((a, b) => (away(b) < away(a) ? b : a)).at : null;
}

export interface Fittings {
  readonly group: THREE.Group;
  setProps(props: RockSnapshot['props']): void;
  setHoles(holes: readonly RockHole[]): void;
  setFires(fires: RockSnapshot['fires']): void;
  /** Timber stands under a roof, and every roof is round the bend: from the smithy's side it is seen only out of the adit. */
  seenFrom(place: PlaceId, near: Readonly<THREE.Vector3>): void;
}

export function createFittings(): Fittings {
  const group = new THREE.Group();
  group.name = 'fittings';
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, most: number, shadow = true) => {
    const mesh = new THREE.InstancedMesh(geometry, material, most);
    mesh.count = 0;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const timber = createTimberMaterial(0x8a7860, 0x43382c);
  // Round posts with the bark off, squared caps, and wedges between cap and roof.
  const posts = many(timberShape(new THREE.CylinderGeometry(0.46, 0.5, 1, 10, 3)), timber, MOST.posts);
  const caps = many(timberShape(new THREE.BoxGeometry(1, 1, 1, 1, 3, 1)), timber, MOST.posts);
  const logs = many(timberShape(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)), createTimberMaterial(0x5f5040, 0x2a231c), MOST.logs);
  const mouths = many(joined([new THREE.CircleGeometry(1, 14)]), new THREE.MeshBasicMaterial({ color: 0x030303 }), MOST.holes, false);
  const collars = many(joined([new THREE.TorusGeometry(1.12, 0.16, 5, 14)]), standard({ color: 0xb3ab9a, roughness: 1 }), MOST.holes, false);
  // Along +X into the hole: the wedge's edge first, a half-round feather on each side with its ear turned out.
  const wedgeShape = joined([new THREE.CylinderGeometry(0.3, 1, 1, 4), -0.5, 0, 0, 0, Math.PI / 4, -Math.PI / 2]);
  const wedges = many(wedgeShape, standard(WORN_IRON), MOST.holes);
  const feather = (side: number) => [
    [new THREE.BoxGeometry(0.05, 0.006, 0.017), -0.01, side * 0.0105] as const,
    [new THREE.BoxGeometry(0.005, 0.015, 0.017), -0.034, side * 0.017] as const,
  ];
  const feathers = many(joined(...feather(1), ...feather(-1)), standard(IRON), MOST.holes);
  feathers.name = 'feathers';

  const at = new THREE.Vector3(), size = new THREE.Vector3(), turn = new THREE.Quaternion(), lean = new THREE.Quaternion();
  const matrix = new THREE.Matrix4(), dir = new THREE.Vector3(), offset = new THREE.Vector3(), spread = new THREE.Vector3();
  const add = (mesh: THREE.InstancedMesh) => {
    if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, matrix.compose(at, turn, size));
  };
  const done = (...meshes: THREE.InstancedMesh[]) => {
    for (const mesh of meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      // Left out where none of them is in view, or in reach of the flame.
      mesh.computeBoundingSphere();
    }
  };
  const clear = (...meshes: THREE.InstancedMesh[]) => {
    for (const mesh of meshes) mesh.count = 0;
  };

  return {
    group,
    seenFrom(place, near) {
      posts.visible = caps.visible = place === 'mine' || near.x > SITE.hill.minX;
    },
    setProps(props) {
      clear(posts, caps);
      for (const { at: foot, yaw, kind, heightM, widthM, thicknessM, load01 } of props) {
        turn.setFromAxisAngle(UP, yaw);
        // A post under load bows a little, which a miner sees before he hears it.
        lean.setFromAxisAngle(X, 0.035 * load01);
        const capM = kind === 'set' ? thicknessM : 0.05;
        const wedgeM = 0.03, postM = heightM - capM - wedgeM;
        for (const side of kind === 'set' ? [-1, 1] : [0]) {
          at.set(side * (widthM / 2 - thicknessM / 2), postM / 2, 0).applyQuaternion(turn).add(offset.fromArray(foot));
          turn.multiply(lean);
          size.set(thicknessM, postM, thicknessM);
          add(posts);
          turn.setFromAxisAngle(UP, yaw);
        }
        // The cap lies with its grain from wall to wall.
        lean.setFromAxisAngle(offset.set(0, 0, 1), Math.PI / 2);
        at.set(0, postM + capM / 2, 0).applyQuaternion(turn).add(offset.fromArray(foot));
        turn.multiply(lean);
        size.set(capM, kind === 'set' ? widthM : 0.3, thicknessM);
        add(caps);
        for (const side of kind === 'set' ? [-1, 1] : [0]) {
          turn.setFromAxisAngle(UP, yaw);
          at.set(side * (widthM / 2 - thicknessM / 2), heightM - wedgeM / 2, 0).applyQuaternion(turn).add(offset.fromArray(foot));
          turn.multiply(lean);
          size.set(wedgeM, 0.16, 0.07);
          add(caps);
        }
      }
      done(posts, caps);
    },
    setHoles(holes) {
      clear(mouths, collars, wedges, feathers);
      for (const { at: mouth, dir: into, radiusM, wedge, depthM } of holes) {
        if (depthM <= 0) continue;
        dir.fromArray(into).normalize();
        turn.setFromUnitVectors(offset.set(0, 0, -1), dir);
        at.fromArray(mouth).addScaledVector(dir, -0.004);
        size.setScalar(Math.max(0.008, radiusM));
        add(mouths);
        add(collars);
        if (!wedge) continue;
        // The feathers bear on the two halves that are to part, on either side of the line of holes.
        const line = nextInLine(mouth, holes);
        if (line && spread.crossVectors(dir, offset.fromArray(line).sub(at.fromArray(mouth))).lengthSq() > 1e-6) {
          spread.normalize();
          turn.setFromRotationMatrix(matrix.makeBasis(dir, spread, offset.crossVectors(dir, spread)));
        } else turn.setFromUnitVectors(X, dir);
        at.fromArray(mouth);
        size.setScalar(1);
        add(feathers);
        lean.setFromAxisAngle(offset.set(0, 0, 1), wedge.bentRad);
        turn.multiply(lean);
        const out = wedgeOutM(wedge.load01);
        at.addScaledVector(dir, 0.115 - out);
        size.set(0.115, 0.0105, 0.0105);
        add(wedges);
      }
      done(mouths, collars, wedges, feathers);
    },
    setFires(fires) {
      clear(logs);
      fires.forEach(({ at: foot, heat01 }, n) => {
        // It burns down: the stack sinks as the fire dies.
        const left = 0.35 + 0.65 * heat01;
        for (let i = 0; i < 14; i++) {
          const row = Math.floor(i / 4), across = (i % 4) - 1.5;
          turn.setFromAxisAngle(UP, n * 1.7 + (row % 2 ? Math.PI / 2 : 0) + across * 0.09);
          turn.multiply(lean.setFromAxisAngle(offset.set(0, 0, 1), Math.PI / 2));
          offset.set(row % 2 ? across * 0.13 : 0, (0.05 + row * 0.095) * left, row % 2 ? 0 : across * 0.13).applyAxisAngle(UP, n * 1.7);
          at.fromArray(foot).add(offset);
          size.set(0.095, 0.56, 0.095);
          add(logs);
        }
      });
      done(logs);
    },
  };
}
