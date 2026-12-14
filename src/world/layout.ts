/**
 * Smithy floor plan. Units: metres, floor at y = 0, interior x in [-3, 3], z in [-2.4, 2.4].
 * The back wall (hearth side) is at z = -2.4, the doorway is in the front wall at z = +2.4.
 * The smith works facing -Z: anvil in front, hearth beyond it, tub to the right, bellows to the left.
 */
import type { AnvilGeometry } from '../contracts/anvil';
import { PLATE_CONTACT_M, WORLD } from '../contracts/constants';

export const ROOM = { minX: -3, maxX: 3, minZ: -2.4, maxZ: 2.4, wallT: 0.5, eaveY: 2.5, ridgeY: 3.95 } as const;

/** Hearth masonry footprint and fire pot. */
export const HEARTH = {
  minX: -1.7,
  maxX: -0.3,
  minZ: -2.4,
  maxZ: -1.42,
  topY: 0.78,
  /** Fire pot (recess holding the coal bed). */
  pot: { minX: -1.3, maxX: -0.7, minZ: -2.12, maxZ: -1.56, floorY: 0.56 },
  /** Hottest point of the bed (in front of the tuyere). */
  fire: { x: -1.0, y: 0.84, z: -1.84 },
  hoodBottomY: 1.78,
  hoodTopY: 2.5,
} as const;

export const BELLOWS = {
  /** Hinge (nozzle end) of the boards. */
  hingeX: -1.86,
  tailX: -2.82,
  z: -1.95,
  halfWidth: 0.27,
  bottomY: 0.56,
  /** Lever pivot on the back post; handle runs toward +Z. */
  pivot: { x: -2.4, y: 1.45, z: -2.3 },
  leverLength: 0.95,
} as const;

/** Stump centre; the anvil body is centred on it. */
/** The stump under the anvil: an oak round, `stumpFootRadius` at the floor tapering to `stumpTopRadius` at its top. */
export const ANVIL = {
  x: -0.5, z: -0.5, stumpTopRadius: 0.235, stumpFootRadius: 0.26, stumpTopY: WORLD.anvilFaceHeightM - 0.3,
} as const;
/** Anvil-local (relative to stump centre) extents along X: horn tip, step, face, heel. */
export const ANVIL_X = { hornTip: -0.56, step0: -0.28, face0: -0.18, face1: 0.22 } as const;

/**
 * The anvil's body, from wide feet on the stump through a waist up under the face: rounded rectangles `w` along x by
 * `d` along z, corner radius `r`, at `y` above the stump's top, centred at anvil-local x `centreX` (mid-face) and z 0.
 * Between levels the section runs straight from one to the next. The mesh is lofted from it (`buildAnvil`), and an
 * offcut lands on it (`offcutBody.ts`).
 */
export const ANVIL_BODY = {
  centreX: (ANVIL_X.face0 + ANVIL_X.face1) / 2,
  levels: [
    { y: 0, w: 0.42, d: 0.27, r: 0.035 },
    { y: 0.03, w: 0.4, d: 0.25, r: 0.03 },
    { y: 0.075, w: 0.27, d: 0.17, r: 0.03 },
    { y: 0.125, w: 0.19, d: 0.11, r: 0.025 },
    { y: 0.175, w: 0.23, d: 0.1, r: 0.02 },
    { y: 0.215, w: 0.38, d: 0.104, r: 0.014 },
    { y: 0.24, w: 0.395, d: 0.106, r: 0.012 },
  ],
} as const;

/** Working surfaces in the anvil-local frame of contracts/anvil.ts. The anvil mesh is built from this. */
export const ANVIL_GEOMETRY: AnvilGeometry = (() => {
  const stepTopY = -0.035;
  const horn: { x: number; axisY: number; radius: number }[] = [];
  const samples = 12;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    horn.push({
      x: ANVIL_X.step0 + 0.01 + (ANVIL_X.hornTip - ANVIL_X.step0 - 0.01) * t,
      axisY: stepTopY - 0.047 + 0.035 * t * t,
      radius: 0.047 * Math.pow(1 - t, 0.85) + 0.005,
    });
  }
  return {
    origin: [ANVIL.x, WORLD.anvilFaceHeightM, ANVIL.z],
    face: { x0: ANVIL_X.face0, x1: ANVIL_X.face1, halfWidth: 0.055, edgeRadius: 0.007 },
    step: { x0: ANVIL_X.step0, x1: ANVIL_X.face0, halfWidth: 0.05, topY: stepTopY },
    horn,
    hardy: { x: ANVIL_X.face1 - 0.045, halfSize: 0.012 },
    pritchel: { x: ANVIL_X.face1 - 0.1, radius: 0.008 },
  };
})();

export const TUB = { x: 0.38, z: -1.78, radius: 0.31, height: 0.6, waterY: 0.52 } as const;

/**
 * Temper plate: ~25 mm wrought iron lying on the hearth capstone (baseY = HEARTH.topY), on the left shoulder beside
 * the fire pot. The smith faces it square on from in front, inside the hood's front-left post. (On the right shoulder
 * the anvil kept the smith to the front-right, and from there the front-right post hid the plate.) It is
 * PLATE_CONTACT_M.toM − fromM deep along the bar.
 */
export const PLATE = { minX: -1.56, maxX: -1.34, minZ: -1.86, maxZ: -1.56, baseY: HEARTH.topY, thickness: 0.025 } as const;

/** Magnet: hangs on a chain from an iron arm on a floor post just in front of the hearth's right corner. */
export const MAGNET = { x: -0.12, z: -1.2, postZ: -1.4, armY: 1.55, chainLen: 0.3 } as const;

/**
 * Oil quench pot (x nudged from 0.90 to 0.92 so its collider clears the tub's). Deep enough that OIL_REACH_M of bar,
 * plunged like the tub's, stays off its floor (the inside bottom at floorY).
 */
export const OIL_POT = { x: 0.92, z: -1.6, radius: 0.17, height: 0.5, surfaceY: 0.45, floorY: 0.04 } as const;

/** Oil anchor plunge, and how far along the bar it meets the oil: a hair before IMMERSION_FROM.oil of stock (90 mm). */
const OIL_PLUNGE = (65 * Math.PI) / 180;
const OIL_SURFACE_ALONG_M = 0.085;

export const RACK = { minX: 1.05, maxX: 1.85, minZ: -2.38, maxZ: -1.94, topY: 0.87 } as const;

export const DOOR = { minX: 0.85, maxX: 1.95, topY: 2.05 } as const;
export const WINDOW = { minZ: 0.35, maxZ: 1.15, minY: 1.0, maxY: 1.75 } as const;

/**
 * Billet rest poses: tang position + direction (unit-ish) toward the tip.
 * Hearth: nearly level, nestled along a ridge of coals from the pot's front edge toward the fire.
 * Tub: plunged steeply, tang above the water inside the rim.
 */
export const BAR_POSES = {
  rack: { tang: [1.25, 0.87 + 0.012, -2.0], dir: [1, 0, 0] },
  hearth: { tang: [-1.0, 0.846, -1.6], dir: [0, -Math.sin((4 * Math.PI) / 180), -Math.cos((4 * Math.PI) / 180)] },
  anvil: { tang: [-0.5 - 0.235, WORLD.anvilFaceHeightM, -0.5], dir: [1, 0, 0] },
  tub: { tang: [0.38, 0.595, -1.78 + 0.13], dir: [0, -Math.sin((65 * Math.PI) / 180), -Math.cos((65 * Math.PI) / 180)] },
  /**
   * Like the tub: tang just above the rim inside it, bar plunged ~65 deg tip-first, meeting the oil OIL_SURFACE_ALONG_M in.
   * The game slides a bar longer than that plus OIL_REACH_M back out along this axis, so the tip stays off the floor.
   */
  oil: {
    tang: [OIL_POT.x, OIL_POT.surfaceY + OIL_SURFACE_ALONG_M * Math.sin(OIL_PLUNGE), OIL_POT.z + 0.13],
    dir: [0, -Math.sin(OIL_PLUNGE), -Math.cos(OIL_PLUNGE)],
  },
  /** On the plate top, bar lying flat along -Z, tang overhanging the plate's near edge by PLATE_CONTACT_M.fromM. */
  plate: { tang: [(PLATE.minX + PLATE.maxX) / 2, PLATE.baseY + PLATE.thickness, PLATE.maxZ + PLATE_CONTACT_M.fromM], dir: [0, 0, -1] },
} as const;

export const SPAWN ={ x: 1.4, z: 1.55, yaw: 0.62 } as const;
