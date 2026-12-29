/** Everything the workshop puts into the smithy's scene in a Journey: the ruin, the yard, what is built, and the day's light. */
import { DoubleSide, Group, MeshStandardMaterial, type Scene } from 'three';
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

export function createWorkshopWorld(scene: Scene, spots: Parameters<typeof buildFixedParts>[3]) {
  const room = roomOf(scene);
  const group = new Group();
  group.name = 'workshop';
  // Two batches: from indoors most of the yard is out of view, and few of its things need to throw a shadow.
  const indoors = new PartBatch(mulberry32(77)), outdoors = new PartBatch(mulberry32(78));
  // The floor's material has marks painted for the room: sand is plain.
  const sand = new MeshStandardMaterial({ vertexColors: true, roughness: 1, normalMap: room.textures.hessian.normalMap });
  for (const key of ['hearthStone', 'timber', 'oak', 'iron', 'clay', 'slate'] as const) indoors.define(key, room.mats[key], TILES[key]);
  indoors.define('floor', sand, TILES.hessian, { cast: false, receive: true });
  for (const key of ['hearthStone', 'timber', 'oak', 'iron', 'clay', 'ash', 'leather', 'ground'] as const) {
    outdoors.define(key, room.mats[key], TILES[key], { cast: key === 'timber' || key === 'ground' || key === 'clay', receive: true });
  }
  outdoors.define('floor', sand, TILES.hessian, { cast: false, receive: true });
  outdoors.define('leaf', new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }), [1, 1]);
  outdoors.define('blob', createBlobMaterial(), [1, 1], { cast: false, receive: false });
  const yard = createYard(room, outdoors, group);
  buildFixedParts(indoors, outdoors, room.roofGap, spots);
  for (const batch of [indoors, outdoors]) batch.build(group);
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
    show(label: string, on: boolean) {
      for (const batch of [indoors, outdoors]) batch.parts.show(label, on);
    },
    showInRoom: (part: RoomPart, on: boolean) => showInRoom(room, part, on),
  };
}
export type WorkshopWorld = ReturnType<typeof createWorkshopWorld>;
