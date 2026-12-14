/**
 * Strike v2 phase C (docs/17 §4.6): the offcut prop. A piece of bar that fell off the bar drops nearly straight down,
 * nudged along the bar toward the end it fell from, onto the anvil if any of its length is over it (where it lies) or
 * else to the floor beside it (where it bounces once or twice); it lies glowing by its heat while it cools, and fades
 * out. Cosmetic: not a
 * workpiece, not saved. The motion is `offcutBody.ts`.
 *
 * It is placed from the bar's mesh transform: the mesh's local x runs along the bar from the tang, so a piece that
 * fell off the `tip` end spans [atM, atM + lengthM] and one off the `tang` end [atM - lengthM, atM]. The game calls
 * `drop` before the bar is shortened, so the mesh still shows the whole bar.
 */
import { BoxGeometry, Color, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from 'three';
import type { OffcutFacts } from '../contracts/world';
import { blackbodyRGB, type RGB } from '../render';
import {
  createBody, groundUnder, landingS, OFFCUT, opacity, stepBody, tilt01, type Ground, type OffcutBody,
} from './offcutBody';

export interface OffcutProps {
  /** Drop a piece from the bar whose mesh has world matrix `barWorld`. Returns the seconds until it first lands. */
  drop(offcut: OffcutFacts, barWorld: Matrix4): { fallS: number };
  update(dtS: number): void;
  /** Pieces alive. */
  readonly count: number;
}

interface Piece {
  body: OffcutBody;
  /** The ground under its whole length as it lies (`groundUnder`). */
  ground: Ground;
  mesh: Mesh<BoxGeometry, MeshStandardMaterial>;
  /** Orientation at the bar and lying flat, for the tip over. */
  from: Quaternion;
  flat: Quaternion;
  fading: boolean;
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

export function createOffcutProps(parent: Object3D): OffcutProps {
  const pieces: Piece[] = [];
  const colour: RGB = { r: 0, g: 0, b: 0 };
  const centre = new Vector3();
  const scale = new Vector3();
  const axis = new Vector3();
  const from = new Quaternion();

  const remove = (i: number) => {
    const piece = pieces[i]!;
    parent.remove(piece.mesh);
    piece.mesh.geometry.dispose();
    piece.mesh.material.dispose();
    pieces.splice(i, 1);
  };

  return {
    get count() {
      return pieces.length;
    },
    drop(offcut, barWorld) {
      const length = Math.max(0.004, offcut.lengthM);
      const thick = Math.max(0.002, Math.sqrt(Math.max(0, offcut.areaM2)));
      const alongM = offcut.end === 'tip' ? offcut.atM + length / 2 : offcut.atM - length / 2;
      barWorld.decompose(centre, from, scale);
      centre.copy(X).multiplyScalar(alongM).applyMatrix4(barWorld);
      axis.copy(X).applyQuaternion(from);
      // It drops, pushed a little along the bar toward the end it fell from: the bar's axis on the floor plane,
      // unnormalised, so a level bar gives the whole push and an upright one none.
      const toFree = offcut.end === 'tip' ? 1 : -1;
      // It lands where any of its length would: the ground under the box as it lies, along the bar's floor axis.
      const ground = groundUnder(length, axis.x, axis.z, thick / 2);
      const body = createBody(centre.x, centre.y, centre.z, axis.x * toFree, axis.z * toFree, thick, offcut.tempK, ground);
      const mesh = new Mesh(
        new BoxGeometry(length, thick, thick),
        new MeshStandardMaterial({ color: new Color(0.03, 0.028, 0.027), roughness: 0.7, metalness: 0.4 }),
      );
      mesh.name = 'offcut';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // A prop is not a target: the reticle's ray ignores it.
      mesh.raycast = () => {};
      const flat = new Quaternion().setFromAxisAngle(Y, Math.atan2(-axis.z, axis.x));
      const piece: Piece = { body, ground, mesh, from: from.clone(), flat, fading: false };
      mesh.position.set(body.x, body.y, body.z);
      mesh.quaternion.copy(piece.from);
      parent.add(mesh);
      pieces.push(piece);
      // The oldest goes first.
      while (pieces.length > OFFCUT.maxLive) remove(0);
      return { fallS: landingS(body, ground) };
    },
    update(dtS) {
      for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i]!;
        const { body, mesh } = piece;
        stepBody(body, dtS, piece.ground);
        const alpha = opacity(body.startK, body.ageS);
        if (alpha <= 0) {
          remove(i);
          continue;
        }
        mesh.position.set(body.x, body.y, body.z);
        mesh.quaternion.slerpQuaternions(piece.from, piece.flat, tilt01(body));
        blackbodyRGB(body.tempK, colour);
        mesh.material.emissive.setRGB(colour.r, colour.g, colour.b);
        if (alpha < 1) {
          if (!piece.fading) {
            piece.fading = true;
            mesh.material.transparent = true;
            mesh.material.needsUpdate = true;
          }
          mesh.material.opacity = alpha;
        }
      }
    },
  };
}
