/** What a Journey's pieces carry beyond Free forge's, read from a save: what is malformed is dropped, not trusted. */
import { BILLET } from '../contracts/constants';
import type { Eye, Workpiece } from '../contracts/workpiece';

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const eyeOk = (eye: Eye): boolean =>
  Number.isInteger(eye.station) && eye.station >= 0 && eye.station < BILLET.stations
  && [eye.along01, eye.axisRad, eye.acrossM, eye.lengthM, eye.widthM, eye.depth01].every(finite)
  && eye.lengthM > 0 && eye.widthM > 0 && eye.depth01 >= 0 && eye.depth01 <= 1;

/** `piece` with bends, eyes and iron that can be worked with, changed in place. */
export function soundPiece(piece: Workpiece): Workpiece {
  const { bend } = piece.shape;
  if (bend !== undefined && !(bend instanceof Float32Array && bend.length === BILLET.stations * 2 && bend.every(finite))) delete piece.shape.bend;
  if (piece.eyes !== undefined && !(Array.isArray(piece.eyes) && piece.eyes.length <= 2 && piece.eyes.every(eyeOk))) delete piece.eyes;
  const iron = piece.composition;
  if (iron !== undefined && !(iron && [iron.c, iron.s, iron.p, iron.slag].every((x) => finite(x) && x >= 0))) delete piece.composition;
  return piece;
}
