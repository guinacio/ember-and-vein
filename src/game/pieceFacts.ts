/** What a Journey's pieces carry beyond Free forge's, read from a save: what is malformed is dropped, not trusted. */
import type { BilletShape } from '../contracts/billet';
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

/** Eyes after a `remove`, on the slabs that hold their metal now. One whose slab was cut away is gone. */
export function remapEyes(eyes: readonly Eye[], after: Readonly<BilletShape>, source: Uint8Array): Eye[] {
  return eyes.flatMap((eye) => {
    const slabs = [...source.keys()].filter((i) => source[i] === eye.station);
    let left = eye.along01 * slabs.reduce((sum, i) => sum + after.ds[i]!, 0);
    for (const i of slabs) {
      if (left <= after.ds[i]! || i === slabs.at(-1)) return [{ ...eye, station: i, along01: Math.min(1, left / after.ds[i]!) }];
      left -= after.ds[i]!;
    }
    return [];
  });
}
