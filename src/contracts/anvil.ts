/**
 * The anvil's working surfaces as plain data, for contact, handling and tools (M1 onward).
 *
 * Anvil-local frame, metres. The origin lies on the face's centre line above the stump centre, at
 * face height. Axes are parallel to the world's: +x toward the heel (the horn is at -x), +y up, +z
 * toward the smith, so the near edge is at +z. The world builds its anvil mesh from the same data, so
 * the two cannot drift apart. Frozen by docs/10 (M0).
 */
export interface AnvilGeometry {
  /** World position of the local origin. */
  origin: readonly [x: number, y: number, z: number];
  /** Hardened face, top at y = 0. Both long edges share one radius for now. */
  face: { x0: number; x1: number; halfWidth: number; edgeRadius: number };
  /** Softer cutting step between the horn and the face, top below the face. */
  step: { x0: number; x1: number; halfWidth: number; topY: number };
  /**
   * Horn as a tapered round, sampled from its base at the step to its tip (x decreasing).
   * Each sample gives the height of the horn's axis and its radius there; interpolate linearly.
   */
  horn: readonly { x: number; axisY: number; radius: number }[];
  /** Square hardy hole on the face, centred on the centre line. */
  hardy: { x: number; halfSize: number };
  /** Round pritchel hole on the face, centred on the centre line. */
  pritchel: { x: number; radius: number };
}
