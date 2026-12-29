/** What a Journey's pieces carry beyond Free forge's, read from a save: what is malformed is dropped, not trusted. */
import type { BilletShape } from '../contracts/billet';
import { BILLET } from '../contracts/constants';
import type { Eye, Workpiece } from '../contracts/workpiece';
import { metalAfter } from './holes';

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const eyeOk = (eye: Eye): boolean =>
  Number.isInteger(eye.station) && eye.station >= 0 && eye.station < BILLET.stations
  && [eye.along01, eye.axisRad, eye.acrossM, eye.lengthM, eye.widthM, eye.depth01].every(finite)
  && eye.lengthM > 0 && eye.widthM > 0 && eye.depth01 >= 0 && eye.depth01 <= 1;

/** `piece` with bends, eyes and iron that can be worked with, changed in place. In a Journey none is ever finished. */
export function soundPiece(piece: Workpiece): Workpiece {
  const { bend } = piece.shape;
  if (bend !== undefined && !(bend instanceof Float32Array && bend.length === BILLET.stations * 2 && bend.every(finite))) delete piece.shape.bend;
  if (piece.eyes !== undefined && !(Array.isArray(piece.eyes) && piece.eyes.length <= 2 && piece.eyes.every(eyeOk))) delete piece.eyes;
  const iron = piece.composition;
  if (iron !== undefined && !(iron && [iron.c, iron.s, iron.p, iron.slag].every((x) => finite(x) && x >= 0))) delete piece.composition;
  piece.status = { ...piece.status, finished: false };
  return piece;
}

/**
 * Eyes after a `remove`, each where its own metal is now (`metalAfter`). An eye with an end past an end of the bar was cut
 * through: what is left of it is an open fork, and no eye.
 */
export function remapEyes(eyes: readonly Eye[], before: Readonly<BilletShape>, after: Readonly<BilletShape>, source: Uint8Array): Eye[] {
  return eyes.flatMap((eye) => {
    const place = metalAfter(eye, before, after, source);
    if (!place) return [];
    const beginsM = after.ds.subarray(0, place.station).reduce((sum, ds) => sum + ds, 0);
    const atM = beginsM + place.along01 * after.ds[place.station]!, lengthM = after.ds.reduce((sum, ds) => sum + ds, 0);
    return atM < eye.lengthM / 2 || lengthM - atM < eye.lengthM / 2 ? [] : [{ ...eye, ...place }];
  });
}
