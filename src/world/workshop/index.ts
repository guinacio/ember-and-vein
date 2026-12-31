/** Everything the workshop puts into the smithy's scene in a Journey: the ruin, the yard, what is built, and the day's light. */
import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Scene } from 'three';
import type { PlaceId } from '../../contracts/place';
import { createBlobMaterial } from '../props';
import { TILES } from '../materials';
import { mulberry32 } from '../rng';
import { barkTextures } from '../textures';
import { canopyMaterial } from '../yard/sprays';
import { createYard } from '../yard';
import { createDaylight } from './daylight';
import { createFurniture, faintOf } from './furniture';
import { createItemLooks } from './looks';
import { buildFixedParts } from './masonry';
import { PartBatch } from './parts';
import { createTimberPiles } from './piles';
import { roomOf, showInRoom, type RoomPart } from './room';
import { createStakes } from './stakes';
import { createJointSteam } from './steam';
import { drawnFirst, noShape } from './warm';

const ROOM_PARTS: readonly RoomPart[] = ['hood', 'door', 'stock', 'spare', 'bench', 'grindstone', 'oil', 'plate'];

export function createWorkshopWorld(scenes: Readonly<Record<PlaceId, Scene>>, spots: Parameters<typeof buildFixedParts>[3]) {
  const scene = scenes.smithy, room = roomOf(scene);
  const group = new Group();
  group.name = 'workshop';
  // From indoors most of the yard is out of view, and few of its things need to throw a shadow. What is by the stream and
  // beyond it is behind whoever looks at the smithy, and out of reach of the hearth's light.
  const indoors = new PartBatch(mulberry32(77)), outdoors = new PartBatch(mulberry32(78)), far = new PartBatch(mulberry32(80));
  const batches = [indoors, outdoors, far];
  // The floor's material has marks painted for the room: sand is plain.
  const sand = new MeshStandardMaterial({ vertexColors: true, roughness: 1, normalMap: room.textures.hessian.normalMap });
  // The iron is bands that lie on wood and stone, which throw the shadow.
  for (const key of ['hearthStone', 'timber', 'oak', 'iron', 'clay', 'slate'] as const) indoors.define(key, room.mats[key], TILES[key], { cast: key !== 'iron', receive: true });
  indoors.define('floor', sand, TILES.hessian, { cast: false, receive: true });
  for (const key of ['hearthStone', 'timber', 'oak', 'iron', 'clay', 'ash', 'leather', 'ground'] as const) {
    outdoors.define(key, room.mats[key], TILES[key], { cast: key === 'timber' || key === 'ground' || key === 'clay', receive: true });
  }
  outdoors.define('floor', sand, TILES.hessian, { cast: false, receive: true });
  outdoors.define('blob', createBlobMaterial(), [1, 1], { cast: false, receive: false });
  far.define('hearthStone', room.mats.hearthStone, TILES.hearthStone, { cast: false, receive: true });
  far.define('timber', new MeshStandardMaterial({ ...barkTextures(), vertexColors: true, roughness: 1 }), [1, 1]);
  outdoors.define('bracken', new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }), [1, 1], { cast: false, receive: true });
  far.define('leaf', canopyMaterial(), [1, 1]);
  const yard = createYard(room, outdoors, far, group);
  buildFixedParts(indoors, outdoors, room.roofGap, spots);
  for (const batch of batches) batch.build(group);
  const faint = faintOf(room.mats);
  // A piece whose place is looked for, and the flame of a station's lamp.
  const warm = [faint.timber, new MeshBasicMaterial()].map((material) => drawnFirst(new Mesh(noShape(), material)));
  // The barrow goes on into the mine, where nothing else wears what it is made of.
  const barrow = [room.mats.timber, room.mats.oak, room.mats.iron].map((material) => drawnFirst(new Mesh(noShape(), material)));
  for (const one of [...warm, ...barrow]) one.receiveShadow = true;
  const steam = createJointSteam((label, at01) => indoors.parts.corner(label, at01), mulberry32(79));
  scene.add(group, ...warm, steam.mesh);
  scenes.mine.add(...barrow);
  // The fire's shadows. Whoever comes into the world in the yard has to have them drawn once.
  const fireShadows = room.mouth.shadow;
  const drawOnce = () => void (fireShadows.needsUpdate = true);
  drawOnce();
  // The room as the old smith left it. What stands in it now is shown by whoever knows what is built.
  for (const part of ROOM_PARTS) showInRoom(room, part, false);
  return {
    group,
    yard,
    daylight: createDaylight(room, scene),
    look: createItemLooks(room.textures),
    timber: createTimberPiles(scenes, new MeshStandardMaterial(room.textures.timber)),
    furniture: (build: string) => createFurniture(build, room.mats),
    /** The same, faint, while the player looks for its place. */
    ghost: (build: string) => createFurniture(build, faint, false),
    /** Marks out the ground a build in the yard will stand on, or none. */
    stake: createStakes(group),
    /** Every frame, with the parts of the hearth whose wet joints steam. */
    steam: steam.update,
    /** A part of a build in a fixed place, or of the ruin. */
    show(label: string, on: boolean) {
      for (const batch of batches) batch.parts.show(label, on);
      drawOnce();
    },
    showInRoom(part: RoomPart, on: boolean) {
      showInRoom(room, part, on);
      drawOnce();
    },
    /**
     * Every frame. From the yard nobody can tell whether the fire's shadows move, so out there they stay as they were last
     * drawn: they cost a quarter of the frame.
     */
    fireShadows: (indoors: boolean) => void (fireShadows.autoUpdate = indoors),
  };
}
export type WorkshopWorld = ReturnType<typeof createWorkshopWorld>;
