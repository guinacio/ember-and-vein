/**
 * Timber that lies about, on the ground, the trestles or a rack: in each scene one mesh for every form and wood, however
 * many pieces there are. In the hands or on the barrow a piece moves by itself, and has a look of its own (`looks.ts`).
 */
import { Box3, Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import type { TimberItem } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { isRound, timberColour, timberShape } from './looks';
import { drawnFirst } from './warm';

export interface Resting {
  item: Readonly<TimberItem>;
  place: PlaceId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
}
interface Pile {
  mesh: InstancedMesh;
  /** The piece its shape was made for. Another of the form is that one, stretched. */
  made: Readonly<TimberItem>;
}

/** All of a piece, from the middle of its underside. */
export function timberBox(item: Readonly<TimberItem>): Box3 {
  const { lengthM, widthM, thicknessM } = item;
  const [across, top] = isRound(item) ? [thicknessM * 1.2, thicknessM * 1.18] : [widthM, thicknessM];
  return new Box3(new Vector3(-lengthM / 2, 0, -across / 2), new Vector3(lengthM / 2, top, across / 2));
}

export function createTimberPiles(scenes: Readonly<Record<PlaceId, Object3D>>, material: MeshStandardMaterial) {
  const piles = new Map<string, Pile>();
  const meshOf = (made: Readonly<TimberItem>, room: number, geometry = timberShape(made)): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, room);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.setColorAt(0, timberColour(made));
    return mesh;
  };
  const some: TimberItem = { id: 0, kind: 'timber', form: 'post', wood: 'larch', lengthM: 1, widthM: 0.1, thicknessM: 0.1, moisture01: 0, where: { at: 'hands' } };
  // What comes later stands where the first one did: which shaders are needed also depends on what is drawn before and after.
  const layers = { smithy: new Group(), mine: new Group() };
  for (const place of ['smithy', 'mine'] as const) scenes[place].add(layers[place].add(drawnFirst(meshOf(some, 1))));

  const m = new Matrix4(), q = new Quaternion(), at = new Vector3(), size = new Vector3();
  return {
    /** Draws these, and nothing that lay there before. */
    show(resting: readonly Resting[]): void {
      const heaps = new Map<string, Resting[]>();
      for (const one of resting) {
        const key = `${one.place}:${one.item.form}:${one.item.wood}`;
        heaps.set(key, [...(heaps.get(key) ?? []), one]);
      }
      for (const [key, pile] of piles) if (!heaps.has(key)) pile.mesh.visible = false;
      for (const [key, lying] of heaps) {
        const { place, item } = lying[0]!;
        let pile = piles.get(key);
        if (!pile || pile.mesh.instanceMatrix.count < lying.length) {
          const mesh = meshOf(pile?.made ?? item, Math.max(16, 2 * lying.length), pile?.mesh.geometry);
          pile?.mesh.removeFromParent();
          pile?.mesh.dispose();
          pile = { mesh, made: pile?.made ?? item };
          mesh.name = `timber:${key}`;
          layers[place].add(mesh);
          piles.set(key, pile);
        }
        const { mesh, made } = pile;
        lying.forEach(({ item: one, x, y, z, yaw, roll }, i) => {
          size.set(one.lengthM / made.lengthM, one.thicknessM / made.thicknessM, one.widthM / made.widthM);
          mesh.setMatrixAt(i, m.compose(at.set(x, y, z), q.setFromEuler(new Euler(roll, yaw, 0, 'YXZ')), size));
          mesh.setColorAt(i, timberColour(one));
        });
        mesh.count = lying.length;
        mesh.visible = true;
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
export type TimberPiles = ReturnType<typeof createTimberPiles>;
