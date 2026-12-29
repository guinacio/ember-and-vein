/** Everything the workshop puts into the smithy's scene in a Journey: the ruin, the yard, what is built, and the day's light. */
import { Group, MeshStandardMaterial, type Scene } from 'three';
import { createBlobMaterial } from '../props';
import { TILES } from '../materials';
import { mulberry32 } from '../rng';
import { createYard } from '../yard';
import { createDaylight } from './daylight';
import { createFurniture } from './furniture';
import { createItemLooks } from './looks';
import { buildFixedParts } from './masonry';
import { PartBatch } from './parts';
import { roomOf, showInRoom, type RoomPart } from './room';

const ROOM_PARTS: readonly RoomPart[] = ['hood', 'door', 'stock', 'spare', 'bench', 'grindstone', 'oil', 'plate'];

export function createWorkshopWorld(scene: Scene, spots: Parameters<typeof buildFixedParts>[2]) {
  const room = roomOf(scene);
  const group = new Group();
  group.name = 'workshop';
  const batch = new PartBatch(mulberry32(77));
  // The floor's material has marks painted for the room: sand is plain.
  const sand = new MeshStandardMaterial({ vertexColors: true, roughness: 1, normalMap: room.textures.hessian.normalMap });
  for (const key of ['hearthStone', 'timber', 'oak', 'iron', 'clay', 'ash', 'slate', 'leather', 'ground'] as const) batch.define(key, room.mats[key], TILES[key]);
  batch.define('floor', sand, TILES.hessian, { cast: false, receive: true });
  batch.define('blob', createBlobMaterial(), [1, 1], { cast: false, receive: false });
  const yard = createYard(room, batch, group);
  buildFixedParts(batch, room.roofGap, spots);
  batch.build(group);
  scene.add(group);
  // The room as the old smith left it. What stands in it now is shown by whoever knows what is built.
  for (const part of ROOM_PARTS) showInRoom(room, part, false);
  return {
    group,
    yard,
    daylight: createDaylight(room, scene),
    look: createItemLooks(room.textures),
    furniture: (build: string) => createFurniture(build, room.mats),
    /** A part of a build in a fixed place, or of the ruin. */
    show: (label: string, on: boolean) => batch.parts.show(label, on),
    has: (label: string) => batch.parts.has(label),
    showInRoom: (part: RoomPart, on: boolean) => showInRoom(room, part, on),
  };
}
export type WorkshopWorld = ReturnType<typeof createWorkshopWorld>;
