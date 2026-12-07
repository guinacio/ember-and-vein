/**
 * Smithy floor plan. Units: metres, floor at y = 0, interior x in [-3, 3], z in [-2.4, 2.4].
 * The back wall (hearth side) is at z = -2.4, the doorway is in the front wall at z = +2.4.
 * The smith works facing -Z: anvil in front, hearth beyond it, tub to the right, bellows to the left.
 */
import { WORLD } from '../contracts/constants';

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
export const ANVIL = { x: -0.5, z: -0.5, stumpRadius: 0.25, stumpTopY: WORLD.anvilFaceHeightM - 0.3 } as const;
/** Anvil-local (relative to stump centre) extents along X: horn tip, step, face, heel. */
export const ANVIL_X = { hornTip: -0.56, step0: -0.28, face0: -0.18, face1: 0.22 } as const;

export const TUB = { x: 0.38, z: -1.78, radius: 0.31, height: 0.6, waterY: 0.52 } as const;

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
} as const;

export const SPAWN ={ x: 1.4, z: 1.55, yaw: 0.62 } as const;
