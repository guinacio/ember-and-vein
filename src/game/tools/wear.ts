/**
 * Use changes the piece itself: the edge rounds, a flake is lost, the head spreads, the tool takes a bend (docs/05 §6.4).
 * There is no wear counter. What a blow did is written into the shape, so it shows, and the forge can undo it.
 */
import type { BilletShape } from '../../contracts/billet';
import { BILLET } from '../../contracts/constants';
import type { PartQuality, ToolWear } from '../../contracts/tool';
import type { PieceEnd } from './reading';
import { readPiece } from './reading';

const N = BILLET.stations;
const R = BILLET.radial;
/** The last slab keeps at least this much of its length (m). */
const LEAST_DS_M = 2e-4;

const copy = (shape: Readonly<BilletShape>): BilletShape => ({
  ...shape, ds: shape.ds.slice(), section: shape.section.slice(), offset: shape.offset.slice(), ...(shape.bend ? { bend: shape.bend.slice() } : {}),
});
const frustum = (s: number) => (1 + s + s * s) / 3;

/** Makes a slab fatter by `f` and as much shorter, so no iron comes or goes. */
function upset(shape: BilletShape, i: number, f: number): void {
  for (let k = i * R * 2; k < (i + 1) * R * 2; k++) shape.section[k]! *= f;
  shape.ds[i] = Math.max(LEAST_DS_M, shape.ds[i]! / (f * f));
}

/** Rounds an end by `byM`: metal rolls back from the edge into the body behind it. */
function blunt(shape: BilletShape, end: PieceEnd, halfM: number, byM: number): void {
  if (!(byM > 0)) return;
  const i = end === 'tip' ? N - 1 : 0;
  const cap = end === 'tip' ? shape.endScale : undefined;
  if (cap !== undefined && cap < 1) {
    const bodyM = halfM > 0 ? halfM / cap : 0;
    const next = Math.min(1, bodyM > 0 ? (halfM + byM) / bodyM : cap + 0.05);
    shape.ds[i] = Math.max(LEAST_DS_M, (shape.ds[i]! * frustum(cap)) / frustum(next));
    shape.endScale = next;
    return;
  }
  if (halfM > 0) upset(shape, i, 1 + byM / halfM);
}

const COLD = { atH: 0, bar: { surfaceK: [], coreK: [], scale01: [], workHardening: [], crack: new Array<number>(N).fill(0), burn: new Array<number>(N).fill(0) } };
/** Half the thickness at an end. */
export const endHalfM = (shape: Readonly<BilletShape>, end: PieceEnd): number =>
  readPiece({ shape, rest: COLD as never, composition: { c: 0, s: 0, p: 0, slag: 0 }, hv: new Array<number>(N).fill(0) }).endRadiusM[end];

/** The shape after `wear`; the same object when nothing happened. A tool that broke is cut by the caller. */
export function wornShape(shape: Readonly<BilletShape>, end: PieceEnd, wear: ToolWear): BilletShape {
  if (!(wear.dullM > 0 || wear.chipM > 0 || wear.mushroomM > 0 || Math.abs(wear.bendRad) > 0)) return shape as BilletShape;
  const next = copy(shape);
  const last = end === 'tip' ? N - 1 : 0;
  if (wear.chipM > 0) next.ds[last] = Math.max(LEAST_DS_M, next.ds[last]! - wear.chipM);
  // A lost flake leaves about its own half behind as bluntness.
  blunt(next, end, endHalfM(shape, end), wear.dullM + wear.chipM / 2);
  if (wear.mushroomM > 0) {
    const head = end === 'tip' ? 'tang' : 'tip';
    blunt(next, head, endHalfM(next, head), wear.mushroomM / 2);
  }
  if (wear.bendRad !== 0) {
    next.bend ??= new Float32Array(N * 2);
    const at = end === 'tip' ? N - 4 : 4;
    next.bend[2 * at + 1]! += wear.bendRad;
  }
  return next;
}

/** One of a set stands for all of them: use makes the set a little worse. */
export function wornPart(quality: PartQuality, wear: ToolWear): PartQuality {
  const lost = wear.dullM / 0.003 + wear.chipM / 0.004 + Math.abs(wear.bendRad) + wear.mushroomM / 0.01;
  return lost > 0 ? { ...quality, fit01: Math.max(0, quality.fit01 - lost) } : quality;
}

/** What the player sees of an edge, when a blow has taken it past a mark. Null: nothing new. */
export function wearWords(beforeM: number, afterM: number, wear: ToolWear): { text: string; how: 'dulled' | 'chipped' | 'bent' | 'snapped' | 'headSpread' } | null {
  if (wear.broke) return { text: wear.broke === 'head' ? 'A piece of the head flew off.' : wear.broke === 'edge' ? 'The edge has broken off.' : 'It has snapped.', how: 'snapped' };
  if (wear.chipM > 2e-4) return { text: 'A flake is gone from the edge.', how: 'chipped' };
  if (Math.abs(wear.bendRad) > 0.02) return { text: 'It has taken a bend.', how: 'bent' };
  for (const [m, text] of [[0.0045, 'The point has rolled over. It hardly bites.'], [0.003, 'The edge is blunt.']] as const) {
    if (beforeM < m && afterM >= m) return { text, how: 'dulled' };
  }
  return wear.mushroomM > 2e-4 ? { text: 'The head is spreading.', how: 'headSpread' } : null;
}
