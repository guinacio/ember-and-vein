/**
 * The hill as data (docs/03 §1, §2.1 and §9). Adding a layer, an ore or a hill is adding rows here: no rule names one.
 * Strengths are pascals, energies joules for each cubic metre.
 */
import type { PlaneKind, PropSpec, Vec3 } from '../contracts/rock';
import { SITE } from '../contracts/site';
import type { Plane } from './solid';
import { cross, dot, unit } from './vec';

type Range = readonly [number, number];

export interface Layer {
  id: string;
  /** What it is broken into, a key of `STUFF`, and the ore in it with its share of the volume. */
  waste: string;
  ore?: { stuff: string; share: Range };
  /** Share of the ore that a beaten block loses as dust, and the `STUFF` which that dust is. A block that comes whole keeps it all. */
  dust01: number;
  dustAs?: string;
  bedM: Range;
  jointM: Range;
  bedBond: number;
  jointBond: Range;
  /** Share of its joints that are filled with clay and hold next to nothing. */
  clay01: number;
  /** Strength of the sound rock in tension. */
  tensile: number;
  /** Energy to cut away a volume of it with a keen edge. */
  bite: number;
  /** Strength of the jointed bed in bending, for a roof of it. */
  roof: number;
  /** Hardness of its grains, against that of an edge. */
  grainHV: number;
  quartz01: number;
  /** Earth: it falls apart when it comes loose. */
  soft?: true;
  /** Square pieces of it are building stone. */
  builds?: string;
  /** Pitch of a clear tap (Hz). */
  ringHz: number;
}

/**
 * New rows go at the end. The joints of a layer follow from its place in this list, so a row put before the others would
 * cut every hill anew, and those that were saved with it. The same goes for `bedM` and `jointM`: `VERSION` in `rockCore.ts`.
 */
export const LAYERS: readonly Layer[] = [
  { id: 'bog', waste: 'peat', ore: { stuff: 'bogIron', share: [0.1, 0.22] }, dust01: 0, bedM: [0.16, 0.2], jointM: [0.26, 0.36], bedBond: 2e3, jointBond: [2e3, 3e3],
    clay01: 0.1, tensile: 2e4, bite: 6e4, roof: 5e3, grainHV: 60, quartz01: 0, soft: true, ringHz: 620 },
  { id: 'bogCrust', waste: 'clay', ore: { stuff: 'bogIron', share: [0.4, 0.55] }, dust01: 0, bedM: [0.14, 0.18], jointM: [0.24, 0.34], bedBond: 4e3, jointBond: [6e3, 1e4],
    clay01: 0.2, tensile: 1e5, bite: 3e5, roof: 1e4, grainHV: 150, quartz01: 0, soft: true, ringHz: 640 },
  { id: 'clay', waste: 'clay', dust01: 0, bedM: [0.18, 0.22], jointM: [0.26, 0.36], bedBond: 3e3, jointBond: [3e3, 5e3], clay01: 0, tensile: 3e4, bite: 1e5, roof: 5e3,
    grainHV: 60, quartz01: 0, soft: true, ringHz: 620 },
  { id: 'shale', waste: 'rubble', dust01: 0, bedM: [0.08, 0.15], jointM: [0.25, 0.4], bedBond: 2e4, jointBond: [4e4, 8e4], clay01: 0.35, tensile: 1.5e6, bite: 1.2e7,
    roof: 8e4, grainHV: 120, quartz01: 0.05, ringHz: 660 },
  { id: 'limestone', waste: 'limestone', dust01: 0, bedM: [0.27, 0.39], jointM: [0.35, 0.47], bedBond: 8e5, jointBond: [4e5, 8e5], clay01: 0.3, tensile: 4e6,
    bite: 1.4e8, roof: 2e5, grainHV: 160, quartz01: 0, builds: 'buildingStone', ringHz: 780 },
  { id: 'ironstone', waste: 'limestone', ore: { stuff: 'hematite', share: [0.24, 0.33] }, dust01: 0.67, dustAs: 'rubble', bedM: [0.22, 0.33], jointM: [0.32, 0.43], bedBond: 9e5, jointBond: [7e5, 9.5e5],
    clay01: 0.15, tensile: 5e6, bite: 1.7e8, roof: 2e5, grainHV: 260, quartz01: 0.05, ringHz: 820 },
  { id: 'hardRock', waste: 'rubble', dust01: 0, bedM: [0.4, 0.6], jointM: [0.6, 0.9], bedBond: 1.8e6, jointBond: [2.2e6, 2.8e6], clay01: 0, tensile: 1e7, bite: 3.2e8,
    roof: 6e5, grainHV: 620, quartz01: 0.6, ringHz: 900 },
  { id: 'magnetite', waste: 'rubble', ore: { stuff: 'magnetite', share: [0.5, 0.68] }, dust01: 0.6, dustAs: 'rubble', bedM: [0.4, 0.6], jointM: [0.6, 0.9], bedBond: 1.8e6, jointBond: [2.2e6, 2.8e6],
    clay01: 0, tensile: 9e6, bite: 3e8, roof: 6e5, grainHV: 600, quartz01: 0.4, ringHz: 880 },
];
const row = (id: string) => LAYERS.findIndex((layer) => layer.id === id);
export const layerOf = (id: string): Layer => LAYERS[row(id)]!;

/** Axes of the cracks: `u` across the first joint set, `v` across the second, `w` up through the beds. */
export interface Frame { u: Vec3; v: Vec3; w: Vec3 }

/** A round body in the frame of its rock. */
export interface Lens { at: Vec3; radii: Vec3 }

/** One mass of rock with its own beds. Masses meet at a fault. */
export interface Mass {
  frame: Frame;
  origin: Vec3;
  /** Beds from the lowest up, each row to the height `toM` through the beds, measured from `origin`. */
  fromM: number;
  column: readonly { layer: string; toM: number; /** Its beds and joints are spaced like this layer's. */ cutAs?: string }[];
  /** Where a layer turns into another: ore bodies. */
  lenses: readonly (Lens & { layer: string; inside: readonly string[] })[];
  bounds: readonly Plane[];
}
export interface Box { min: Vec3; max: Vec3 }
export interface Hill {
  masses: readonly Mass[];
  /** Cut out of the rock long ago. */
  openings: readonly Box[];
  /** Open too, but with a lining or the sky in front of whatever is there: it has no faces. */
  air(x: number, y: number, z: number): boolean;
  /** Boxes that hold all of `air`. */
  airIn: readonly Box[];
  /** Where fresh air stands: draughts come and go here. */
  mouths: readonly Box[];
  wet: readonly Lens[];
  /** Pulls a compass (m³ of ore, more or less). */
  magnets: readonly { at: Vec3; pull: number }[];
  props: readonly PropSpec[];
  /** No hill, but one block on level ground: its layer, and its size across the joints and through the bed. */
  trial?: { layer: string; size: Vec3 };
}

const plane = (n: Vec3, through: Vec3, kind: PlaneKind, bond: number, more: Partial<Plane> = {}): Plane => {
  const up = unit(n);
  return { n: up, d: dot(up, through), kind, bond, ...more };
};
const outside = (min: Vec3, max: Vec3): Plane[] => [0, 1, 2].flatMap((axis) => {
  const n = [0, 1, 2].map((i) => Number(i === axis)) as unknown as Vec3;
  return [plane(n, max, 'broken', Infinity, { outside: true }), plane(n.map((v) => -v) as unknown as Vec3, min, 'broken', Infinity, { outside: true })];
});

export function frame(dipDeg: number, yawDeg: number): Frame {
  const [dip, yaw] = [dipDeg, yawDeg].map((deg) => (deg * Math.PI) / 180) as [number, number];
  // Beds sink to the south-east: +x and +z.
  const w: Vec3 = [Math.sin(dip) * Math.SQRT1_2, Math.cos(dip), Math.sin(dip) * Math.SQRT1_2];
  const v = unit(cross([Math.cos(yaw), 0, Math.sin(yaw)], w));
  return { u: cross(w, v), v, w };
}

const DIPPING = frame(12, 14);
const LENS: Vec3 = [23.3, 1, 4.6];
const { hill, bog, adit } = SITE;
/** The rock begins where the lining ends. */
const FROM_X = adit.linedToX - 0.28;
const FAULT: Vec3 = [0.95, 0.15, 0.27];
const FAULT_AT: Vec3 = [27.4, 1, 5.2];
const [, bendZ] = adit.line[2]!;
const [faceX] = adit.line[3]!;
const half = adit.widthM / 2;
const roofY = adit.floorY + adit.heightM;
/** An old working at the foot of the air shaft, and the shaft above the choke that blocks it. */
const SUMP: Box = { min: [25.5, 0.9, 4.8], max: [26.7, 3.1, 6] };
const SHAFT: Box = { min: [25.6, 3.7, 4.9], max: [26.6, hill.maxY, 5.9] };
const ALL_ROCK: readonly Vec3[] = [[FROM_X, hill.minY, hill.minZ], [hill.maxX, hill.maxY, hill.maxZ]];

const inLining = (x: number, y: number, z: number): boolean => x < adit.linedToX + 0.5 && y >= adit.floorY && y < roofY
  && adit.line.slice(1).some(([bx, bz], i) => {
    const [ax, az] = adit.line[i]!;
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < half;
  });
/** A person stands at the edge of the bog, so the air a metre round it counts. */
const OVER_BOG: Box = { min: [bog.minX - 1, 0, bog.minZ - 1], max: [bog.maxX + 1, 2.6, bog.maxZ + 1] };
const LINED: Box = { min: [adit.line[0]![0] - half, adit.floorY, bendZ - half], max: [adit.linedToX + 0.5, roofY, adit.line[0]![1] + half] };
export const inBox = ({ min, max }: Box, x: number, y: number, z: number, more = 0) =>
  x >= min[0] - more && x < max[0] + more && y >= min[1] - more && y < max[1] + more && z >= min[2] - more && z < max[2] + more;

export const THE_HILL: Hill = {
  masses: [
    {
      // The bog cut: peaty clay with nodules, a crust of bog iron, clay, and weak shale at the bottom.
      frame: frame(0, 20), origin: [bog.minX, 0, bog.minZ], fromM: bog.floorY - 0.1,
      column: [{ layer: 'shale', toM: -0.95 }, { layer: 'clay', toM: -0.36 }, { layer: 'bogCrust', toM: -0.19 }, { layer: 'bog', toM: 0 }],
      lenses: [],
      bounds: [...outside([bog.minX, bog.floorY, bog.minZ], [bog.maxX, 1, bog.maxZ])],
    },
    {
      // The old drift: limestone, with ironstone in three of its beds and a band of shale above.
      frame: DIPPING, origin: LENS, fromM: -12,
      column: [{ layer: 'limestone', toM: -0.42 }, { layer: 'limestone', cutAs: 'ironstone', toM: 0.42 }, { layer: 'limestone', toM: 1.25 }, { layer: 'shale', toM: 3 }, { layer: 'limestone', toM: 14 }],
      lenses: [{ layer: 'ironstone', inside: ['limestone'], at: LENS, radii: [1.9, 1.9, 0.5] }],
      bounds: [...outside(ALL_ROCK[0]!, ALL_ROCK[1]!), plane(FAULT, FAULT_AT, 'jointA', 2e5, { open01: 0.95 })],
    },
    {
      // Past the fault: hard rock with black pods.
      frame: DIPPING, origin: FAULT_AT, fromM: -14, column: [{ layer: 'hardRock', toM: 14 }],
      lenses: [
        { layer: 'magnetite', inside: ['hardRock'], at: [30.8, -0.2, 5.6], radii: [1.4, 1.1, 0.8] },
        { layer: 'magnetite', inside: ['hardRock'], at: [32.6, -1.7, 2.9], radii: [1.6, 1.4, 0.9] },
      ],
      bounds: [...outside(ALL_ROCK[0]!, ALL_ROCK[1]!), plane(FAULT.map((v) => -v) as unknown as Vec3, FAULT_AT, 'jointA', 2e5, { open01: 0.95 })],
    },
  ],
  openings: [{ min: [FROM_X - 1, adit.floorY, bendZ - half], max: [faceX, roofY, bendZ + half] }, SUMP, SHAFT],
  air: (x, y, z) => inLining(x, y, z) || inBox(OVER_BOG, x, y, z),
  airIn: [LINED, OVER_BOG],
  mouths: [{ min: [hill.minX - 1, 0, adit.line[0]![1] - 1], max: [hill.minX + 0.8, roofY, adit.line[0]![1] + 1] }, OVER_BOG, { min: [SHAFT.min[0], hill.maxY - 1, SHAFT.min[2]], max: SHAFT.max }],
  // Water comes down the fault, and sweats out of the shale beside it.
  wet: [{ at: [26.6, 2.6, 5.4], radii: [2.2, 2.4, 1.6] }, { at: [22.4, 0.4, 7.4], radii: [1.4, 1, 0.8] }],
  magnets: [{ at: [30.8, -0.2, 5.6], pull: 5 }, { at: [32.6, -1.7, 2.9], pull: 8 }],
  // What the old miners left standing. Their numbers are below zero, so they are never mistaken for the player's.
  props: [16.6, 18.6].map((x, i) => ({
    id: -1 - i, at: [x, adit.floorY, bendZ] as Vec3, yaw: -Math.PI / 2, kind: 'set' as const, heightM: adit.heightM, widthM: adit.widthM - 0.3, thicknessM: 0.15, wood: 'larch', moisture01: 0.2, tight01: 0.8,
  })),
};

/** The wedge trial: a loose block on level ground. */
export const BARE_GROUND: Hill = { masses: [], openings: [], air: () => false, airIn: [], mouths: [], wet: [], magnets: [], props: [],
  trial: { layer: 'limestone', size: [0.45, 0.4, 0.3] } };

export const inLens = ({ at, radii }: Lens, { u, v, w }: Frame, p: Vec3): boolean => {
  const from: Vec3 = [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  return (dot(from, u) / radii[0]) ** 2 + (dot(from, v) / radii[1]) ** 2 + (dot(from, w) / radii[2]) ** 2 < 1;
};
