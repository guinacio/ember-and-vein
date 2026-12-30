/**
 * Places: the scenes a player can be in, and how a body moves through one (docs/07 §3).
 *
 * The smithy's scene holds the yard and the bog cut. The mine is a scene of its own. They swap at a bend in the old
 * adit, which both of them build, so nothing jumps.
 *
 * Frozen for the base game (docs/19). An agent that needs a change describes it in its PR and does not edit this file.
 */
export type PlaceId = 'smithy' | 'mine';

/** Where a person stands and looks. `y` is the floor under them; yaw 0 looks down -Z, as three does. */
export interface Stance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

/** A standing or crouching body: a cylinder of `PLAYER.radius`. */
export const BODY = {
  standingM: 1.75,
  /** The lowest a crouching person fits under. */
  crouchedM: 1.2,
  /** The highest step taken without jumping. There is no jump. */
  stepM: 0.3,
} as const;

/**
 * What can be walked on, in the coordinates of one place's scene. Both calls run several times a frame, so they
 * allocate nothing and take well under 0.05 ms.
 */
export interface WalkSpace {
  /**
   * Height of the floor for a person at (x, z) who was standing at height `fromY`: the highest surface no more than
   * `BODY.stepM` above it. Null: nothing to stand on within 3 m below.
   */
  floorAt(x: number, z: number, fromY: number): number | null;
  /** A body `heightM` tall, standing on `y` at (x, z), touches something solid or leaves the walkable area. */
  blocked(x: number, z: number, y: number, heightM: number): boolean;
  /**
   * Some of what stands here is round, or runs askew to the axes: a step that is blocked is tried a little to one side. Left
   * out in Free forge's smithy, where everything is a box.
   */
  sidesteps?: boolean;
}
