/**
 * Where everything stands (docs/02 §5, docs/03 §1), so that the yard, the hill and the mine meet without asking.
 *
 * One frame for all of it: metres, x east, y up, z south, origin on the smithy's floor. The smithy and the mine are two
 * scenes in the same coordinates, so walking round the bend changes the scene and nothing else.
 *
 * Frozen for the base game (docs/19). Inside these outlines each track places its own things: W the yard, R the rock.
 */

export const SITE = {
  /** The gap in the smithy's front wall, wall thickness included. */
  door: { minX: 0.85, maxX: 1.95, minZ: 2.4, maxZ: 2.9 },
  /** Open ground, level at y = 0. The valley drops away west of it and the wood closes the south. */
  yard: { minX: -3.4, maxX: 9, minZ: 2.9, maxZ: 15 },
  /** Shallow, a step wide, along the south edge; clay, sand and fieldstone in its bank. */
  stream: { minX: -3.4, maxX: 9, minZ: 13.6, maxZ: 15 },
  /** The bog cut: part of the hill's data, dug down from the yard's level. W keeps this ground free. */
  bog: { minX: 3, maxX: 8, minZ: 10, maxZ: 13.6, floorY: -1.2 },
  /** All of the rock there is. Its west face is the hillside at the yard's east edge. */
  hill: { minX: 9, maxX: 49, minZ: -5, maxZ: 19, minY: -6, maxY: 8 },
  adit: {
    /** Middle of the floor from the mouth inwards. The last leg ends at the bare face, 12 m in. */
    line: [[9, 7], [12.6, 7], [15, 5.2], [20.2, 5.2]],
    widthM: 1.6,
    heightM: 2,
    floorY: 0,
    /**
     * From the mouth to here (x) the old lining stands before the rock, and `world/adit.ts` draws it. The rock knows the open
     * space there, but gives no faces for it, so it can neither be seen nor dug.
     */
    linedToX: 15,
  },
  /**
   * Where the scenes change places: across the adit at x = 13.8, half way along its slanting leg, where neither the
   * yard nor the working face can be seen.
   */
  bendX: 13.8,
} as const;

const { line: [, [beforeX, beforeZ], [turnX, turnZ]], widthM } = SITE.adit;
/** The lining is cut aslant where the drift goes straight on: its south wall runs on to here (x). */
export const LINING_ENDS_X = turnX + (widthM / 2) * Math.tan(Math.atan2(beforeZ - turnZ, turnX - beforeX) / 2);
