/**
 * What the smithy's builder leaves for the workshop: the parts of the room that a ruin does not have yet, its materials,
 * and its lights. `SmithyWorld` is frozen and an area is given only the scene, so it is found by the scene.
 */
import type { Mesh, Object3D, Scene, ShaderMaterial } from 'three';
import type { RoofPanel } from '../architecture';
import type { BenchBuild } from '../bench';
import type { FireLights } from '../hearth';
import type { DuskLights } from '../lighting';
import type { SmithyMaterials } from '../materials';
import type { SmithyTextures } from '../textures';
import type { PaintedLight } from './painted';
import type { Parts } from './parts';

export interface Room {
  parts: Parts;
  mats: SmithyMaterials;
  textures: SmithyTextures;
  /** Where the roof has fallen in. */
  roofGap: readonly RoofPanel[];
  lights: DuskLights;
  /** What the fire throws out of the hearth, and the shadows it makes. */
  mouth: FireLights['mouth'];
  sky: Mesh<Mesh['geometry'], ShaderMaterial>;
  showStation: BenchBuild['showStation'];
  /** The light painted into its surfaces, once a Journey has taken it over. */
  painted?: PaintedLight;
  /** The oil pot and the temper plate, by the names of their meshes. */
  scene: Object3D;
}

const ROOMS = new WeakMap<Object3D, Room>();
export const keepRoom = (scene: Scene, room: Omit<Room, 'scene'>): void => void ROOMS.set(scene, { ...room, scene });
export function roomOf(scene: Scene): Room {
  const room = ROOMS.get(scene);
  if (!room) throw new Error('This is not the smithy\'s scene');
  return room;
}

/** What of the finished room is there. Free forge never asks, and keeps all of it. */
export type RoomPart = 'hood' | 'door' | 'stock' | 'spare' | 'bench' | 'grindstone' | 'oil' | 'plate';

const NAMED: Partial<Record<RoomPart, readonly string[]>> = { oil: ['oil:pot', 'oil:lid', 'oil:surface'], plate: ['plate:iron'] };

export function showInRoom(room: Room, part: RoomPart, on: boolean): void {
  room.parts.show(part, on);
  if (part === 'bench') room.showStation('vise', on);
  if (part === 'grindstone') room.showStation('grindstone', on);
  for (const name of NAMED[part] ?? []) {
    const mesh = room.scene.getObjectByName(name);
    if (mesh) mesh.visible = on;
  }
}
