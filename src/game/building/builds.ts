/**
 * What can be built, as data (docs/05 §3.2 and §5). A build is a list of steps. A step takes its materials from what lies
 * within reach and is done by a few acts of the hands, in order. Nothing is locked: a step only waits for what it is made of.
 */
import type { Holder, SmeltUnitKind } from '../../contracts/building';
import type { TimberForm } from '../../contracts/item';
import type { InteractableId } from '../../contracts/world';
import type { Binder } from './hearth';

export type Need =
  | { stuff: string; kg: number }
  | { part: string; count: number }
  | { thing: string }
  | { timber: TimberForm; count: number; wood?: string };

/** What the hands do, and so what it sounds like. */
export type ActSound = 'stone' | 'mortar' | 'clay' | 'mallet' | 'nail' | 'saw' | 'earth' | 'wood' | 'slate' | 'axe' | 'dig';

export interface Step {
  /** One stroke of the hand each: "set the corner stones". */
  acts: readonly string[];
  sound: ActSound;
  takes: readonly Need[];
  /** Wet afterwards, for a night. */
  binder?: Binder;
}

/** Where furniture stands: on a floor, or against or on a wall. */
export interface Footprint {
  widthM: number;
  depthM: number;
  heightM: number;
  /** `hung`: nothing under it. */
  on: 'floor' | 'againstWall' | 'hung';
  yard: boolean;
}

export type Stand =
  | { at: 'fixed'; spots: readonly { x: number; y: number; z: number; yaw: number }[] }
  | { at: 'free'; size: Footprint };

export interface Build {
  id: string;
  name: string;
  stand: Stand;
  steps: readonly Step[];
  /** The build this one goes on top of. */
  on?: string;
  /** Finished, it rolls away: nothing is left where it was built, and it is mended wherever it stands. */
  rolls?: true;
  unit?: SmeltUnitKind;
  station?: InteractableId;
  /** Said when it is finished, in place of its name. */
  done?: string;
  holder?: Pick<Holder, 'takes' | 'maxKg'> & { name: string; slots: readonly { x: number; y: number; z: number; yaw: number; roll: number }[] };
}

/** One stone at the corner of a course. */
export const CORNER_KG = 17;
const BRICK_KG = 3;
const course = (corners: number, strap: boolean): Step => ({
  acts: ['spread the mortar', 'set the corner stones', 'fill in with fieldstone', ...(strap ? ['drive the iron strap round it'] : []), 'tap it level'],
  sound: 'stone', binder: 'mortar',
  takes: [{ stuff: 'buildingStone', kg: corners * CORNER_KG }, { stuff: 'fieldstone', kg: 20 }, { stuff: 'mortar', kg: 10 }, ...(strap ? [{ part: 'strap', count: 1 }] : [])],
});
const bricks = (count: number): Step => ({
  acts: ['bed the bricks in clay', 'press them home'], sound: 'clay', binder: 'clay',
  takes: [{ stuff: 'firebrick', kg: count * BRICK_KG }, { stuff: 'clay', kg: 5 }],
});
const times = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));
const at = (x: number, z: number, yaw = 0, y = 0) => ({ x, y, z, yaw });
const lying = (x: number, y: number, z: number) => ({ x, y, z, yaw: 0, roll: 0 });

/**
 * Marked flat spots in the yard, clear of the ways to the door, the bog and the adit. Whoever works a unit stands before it
 * as its yaw says (`SmeltUnit.pose`): at the bloomery on the stream's side, with the bellows on the right under the lean-to.
 */
export const YARD_SPOTS = {
  clamps: [at(-2.2, 7.7), at(-2.2, 10.1)],
  roastPit: at(0.3, 8.1),
  bloomery: at(0.3, 10.5, Math.PI),
  /** Behind the furnace, headed out between the stone and the stump. */
  barrow: at(-0.1, 9.5, -Math.PI / 2),
  dressingStone: at(2.3, 8.4),
  stump: at(2.3, 10.4),
  trestles: at(-0.9, 12.4),
  trough: at(2.2, 12.4),
} as const;

const fixed = (...spots: ReturnType<typeof at>[]): Stand => ({ at: 'fixed', spots });
const free = (widthM: number, depthM: number, heightM: number, on: Footprint['on'], yard = false): Stand =>
  ({ at: 'free', size: { widthM, depthM, heightM, on, yard } });

const HEARTH_AT = at(-1, -1.9, 0, 0.78);

export const BUILDS: readonly Build[] = [
  // ---- the hearth
  {
    id: 'clearHearth', name: 'Clear the hearth', stand: fixed(HEARTH_AT), station: 'hearth',
    done: 'The fire bed is clear, and dry. Under the stones lay an iron plate, an oil pot and a compass.',
    steps: times(3, () => ({ acts: ['lift the fallen stones', 'throw them clear'], sound: 'stone' as const, takes: [] })),
  },
  { id: 'firepot14', name: 'Firebrick pot', stand: fixed(HEARTH_AT), on: 'clearHearth', steps: times(4, () => bricks(6)) },
  { id: 'firepot18', name: 'Deeper firebrick pot', stand: fixed(HEARTH_AT), on: 'firepot14', steps: times(2, () => bricks(6)) },
  {
    id: 'chimney30', name: 'Hood and chimney to 3.0 m', stand: fixed(at(-1, -2.1, 0, 1.75)), on: 'clearHearth',
    steps: [3, 3, 3, 3, 3, 3, 2].map((corners, i) => course(corners, i === 2 || i === 5)),
  },
  {
    id: 'chimney45', name: 'Chimney to 4.5 m', stand: fixed(at(-1, -2.1, 0, 1.75)), on: 'chimney30',
    steps: [3, 3, 2, 2, 2].map((corners) => course(corners, false)),
  },
  {
    id: 'temperPlate', name: 'Temper plate', stand: fixed(at(-1.45, -1.71, 0, 0.79)), on: 'firepot14', station: 'plate',
    steps: [{ acts: ['lay the plate on the shoulder', 'wedge it level'], sound: 'stone', takes: [{ thing: 'temperPlate' }] }],
  },
  {
    id: 'steelBox', name: 'Steeling box', stand: fixed(at(-0.5, -1.86, Math.PI, 0.78)), on: 'clearHearth', unit: 'steelBox',
    steps: [
      { acts: ['tread sand into the clay', 'press out the floor'], sound: 'clay', binder: 'clay', takes: [{ stuff: 'clay', kg: 10 }, { stuff: 'sand', kg: 5 }] },
      { acts: ['raise the sides', 'smooth the lid'], sound: 'clay', binder: 'clay', takes: [{ stuff: 'clay', kg: 10 }, { stuff: 'sand', kg: 5 }] },
    ],
  },
  // ---- the room
  {
    id: 'roof', name: 'Mend the roof', stand: fixed(at(2, 1.3, 0, 1.7)),
    steps: [
      ...times(2, () => ({ acts: ['lift the purlin', 'seat it on the rafters', 'peg it'], sound: 'mallet' as const, takes: [{ timber: 'beam', count: 1, wood: 'larch' } as Need] })),
      ...times(2, () => ({ acts: ['pass up the slates', 'hang the course', 'nail it'], sound: 'slate' as const, takes: [{ stuff: 'slate', kg: 60 }, { part: 'nail', count: 8 }] as Need[] })),
      { acts: ['cut the boards to the slope', 'nail them over the gable'], sound: 'nail', takes: [{ timber: 'plank', count: 3, wood: 'larch' }, { part: 'nail', count: 4 }] },
    ],
  },
  {
    id: 'door', name: 'Door and shutter', stand: fixed(at(1.75, 2.75, 0, 1.1)),
    steps: [
      { acts: ['lay the planks together', 'nail the ledges', 'hang the door on its hinge'], sound: 'nail', takes: [{ timber: 'plank', count: 9, wood: 'larch' }, { part: 'nail', count: 10 }, { part: 'hinge', count: 1 }] },
      { acts: ['nail up the shutter', 'hang it at the window'], sound: 'nail', takes: [{ timber: 'plank', count: 2, wood: 'larch' }, { part: 'nail', count: 6 }, { part: 'hinge', count: 1 }] },
    ],
  },
  {
    id: 'workbench', name: 'Workbench', stand: fixed(at(2.72, -0.25, 0, 0.6)), station: 'vise',
    steps: [
      { acts: ['cut the joints', 'stand the legs', 'peg them'], sound: 'mallet', takes: [{ timber: 'post', count: 2, wood: 'oak' }] },
      { acts: ['lay the top', 'peg it down'], sound: 'mallet', takes: [{ timber: 'plank', count: 4, wood: 'oak' }] },
      { acts: ['fit the old screw to the jaw', 'bolt the vise to the bench'], sound: 'mallet', takes: [{ timber: 'beam', count: 1, wood: 'oak' }] },
    ],
  },
  {
    id: 'grindstone', name: 'Grindstone frame', stand: fixed(at(-2.6, 0.78, 0, 0.6)), station: 'grindstone',
    steps: [
      { acts: ['cut the joints', 'stand the frame', 'peg it'], sound: 'mallet', takes: [{ timber: 'post', count: 2, wood: 'oak' }] },
      { acts: ['lay the axle in its bearings', 'pin the crank on'], sound: 'mallet', takes: [{ part: 'crank', count: 1 }] },
    ],
  },
  {
    id: 'oilPot', name: 'Oil pot', stand: fixed(at(0.92, -1.6, 0, 0.3)), station: 'oil',
    steps: [
      { acts: ['saw the stand', 'peg it'], sound: 'mallet', takes: [{ timber: 'plank', count: 1, wood: 'oak' }] },
      { acts: ['set the pot on it', 'pour in the oil'], sound: 'stone', takes: [{ thing: 'oilPot' }] },
    ],
  },
  // ---- the yard
  {
    id: 'clamp', name: 'Charcoal clamp', stand: fixed(...YARD_SPOTS.clamps), unit: 'clamp',
    steps: [
      ...times(6, () => ({ acts: ['stack the wood round the post'], sound: 'wood' as const, takes: [{ stuff: 'cordwood', kg: 50 }] as Need[] })),
      { acts: ['lay on bracken', 'heap earth over it', 'open the vents at the foot'], sound: 'earth', takes: [] },
    ],
  },
  {
    id: 'roastPit', name: 'Roast pit', stand: fixed(YARD_SPOTS.roastPit), unit: 'roastPit',
    steps: times(3, () => ({ acts: ['set the ring of stones', 'pack them with earth'], sound: 'stone' as const, takes: [{ stuff: 'fieldstone', kg: 40 }] as Need[] })),
  },
  {
    id: 'bloomery', name: 'Bloomery', stand: fixed(YARD_SPOTS.bloomery), unit: 'bloomery',
    steps: [
      { acts: ['lay the footing', 'set the tuyere'], sound: 'stone', takes: [{ stuff: 'fieldstone', kg: 60 }] },
      ...times(4, () => ({ acts: ['tread sand into the clay', 'lay a ring', 'smooth it'], sound: 'clay' as const, binder: 'clay' as const, takes: [{ stuff: 'clay', kg: 30 }, { stuff: 'sand', kg: 15 }] as Need[] })),
    ],
  },
  {
    id: 'barrow', name: 'Barrow', rolls: true, stand: fixed(YARD_SPOTS.barrow),
    steps: [
      { acts: ['cut the joints', 'peg the frame'], sound: 'mallet', takes: [{ timber: 'plank', count: 3, wood: 'larch' }] },
      { acts: ['saw the wheel round', 'pin it on its axle'], sound: 'mallet', takes: [{ timber: 'plank', count: 1, wood: 'oak' }, { part: 'pin', count: 2 }] },
    ],
  },
  // ---- furniture
  {
    id: 'dryingRack', name: 'Drying rack', stand: free(2.1, 0.7, 1.3, 'floor', true),
    steps: [
      { acts: ['stand the posts', 'peg the rails'], sound: 'mallet', takes: [{ timber: 'post', count: 2, wood: 'larch' }] },
      { acts: ['lay the little roof'], sound: 'nail', takes: [{ timber: 'plank', count: 3, wood: 'larch' }] },
    ],
    holder: { name: 'Drying rack', takes: ['timber'], maxKg: 400, slots: times(9, (i) => lying(0, 0.32 + 0.3 * Math.floor(i / 3), -0.2 + 0.2 * (i % 3))) },
  },
  {
    id: 'barRack', name: 'Bar rack', stand: free(0.9, 0.35, 1.1, 'againstWall'),
    steps: [
      { acts: ['cut the joints', 'stand the posts', 'peg them'], sound: 'mallet', takes: [{ timber: 'post', count: 2, wood: 'oak' }] },
      { acts: ['drive the iron arms in'], sound: 'nail', takes: [{ part: 'bracket', count: 2 }] },
    ],
    holder: { name: 'Bar rack', takes: ['bar', 'blade'], maxKg: 60, slots: times(9, (i) => lying(0, 0.42 + 0.28 * Math.floor(i / 3), -0.06 + 0.08 * (i % 3))) },
  },
  {
    id: 'toolRack', name: 'Tool rack', stand: free(1.2, 0.12, 0.2, 'hung'),
    steps: [{ acts: ['bore the peg holes', 'drive the pegs', 'fix the board to the wall'], sound: 'mallet', takes: [{ timber: 'plank', count: 1, wood: 'oak' }] }],
    // Head up, with the handle hanging down the wall.
    holder: { name: 'Tool rack', takes: ['tool'], maxKg: 40, slots: times(5, (i) => ({ x: -0.48 + 0.24 * i, y: 0.1, z: 0.05, yaw: 0, roll: Math.PI / 2 })) },
  },
  {
    id: 'shelf', name: 'Shelf', stand: free(1.2, 0.26, 0.3, 'hung'),
    steps: [{ acts: ['set the brackets', 'lay the plank', 'nail it'], sound: 'nail', takes: [{ part: 'bracket', count: 2 }, { timber: 'plank', count: 1, wood: 'larch' }] }],
    holder: { name: 'Shelf', takes: ['small'], maxKg: 15, slots: times(5, (i) => lying(-0.48 + 0.24 * i, 0.025, 0)) },
  },
  {
    id: 'oreBin', name: 'Ore bin', stand: free(0.8, 0.6, 0.6, 'floor', true),
    steps: [{ acts: ['saw the boards', 'nail the sides', 'nail the bottom in'], sound: 'nail', takes: [{ timber: 'plank', count: 8, wood: 'larch' }, { part: 'nail', count: 8 }] }],
    holder: { name: 'Ore bin', takes: ['heap'], maxKg: 300, slots: [lying(0, 0.04, 0)] },
  },
  {
    // No larger than this, or one larch would not give the boards for both bins.
    id: 'bunker', name: 'Charcoal bunker', stand: free(0.9, 0.7, 0.75, 'floor', true),
    steps: [{ acts: ['saw the boards', 'nail the sides', 'nail the bottom in'], sound: 'nail', takes: [{ timber: 'plank', count: 10, wood: 'larch' }, { part: 'nail', count: 10 }] }],
    holder: { name: 'Charcoal bunker', takes: ['heap'], maxKg: 90, slots: [lying(0, 0.04, 0)] },
  },
];

/** Inside of a bin (m), within its boards. */
export interface BinSize {
  w: number;
  d: number;
  h: number;
}
/** Null: the build is no bin. */
export const binSize = ({ stand, holder }: Build): BinSize | null => (stand.at === 'free' && holder?.takes.includes('heap')
  ? { w: stand.size.widthM - 0.07, d: stand.size.depthM - 0.07, h: stand.size.heightM - 0.08 } : null);

export const buildOf = (id: string): Build => {
  const build = BUILDS.find((one) => one.id === id);
  if (!build) throw new Error(`There is no build called ${id}`);
  return build;
};
