/**
 * Use changes the piece itself: the edge rounds, a flake is lost, the head spreads, the tool takes a bend (docs/05 §6.4).
 * There is no wear counter. What a blow did is written into the shape, so it shows, and the forge can undo it.
 */
import type { BilletShape } from '../../contracts/billet';
import { BILLET } from '../../contracts/constants';
import type { PartQuality, ToolWear } from '../../contracts/tool';
import { outlineOf, type PieceEnd } from './reading';

const N = BILLET.stations;
const R = BILLET.radial;
/** A slab keeps at least this much of its length (m). */
const LEAST_DS_M = 2e-4;

const copy = (shape: Readonly<BilletShape>): BilletShape => ({
  ...shape, ds: shape.ds.slice(), section: shape.section.slice(), offset: shape.offset.slice(), ...(shape.bend ? { bend: shape.bend.slice() } : {}),
});
const frustum = (s: number) => (1 + s + s * s) / 3;

/** The slab at an end, the one behind it, and how much a tapered tip narrows (1: not at all). */
const endOf = (shape: Readonly<BilletShape>, end: PieceEnd) =>
  (end === 'tip' ? { last: N - 1, behind: N - 2, cap: shape.endScale ?? 1 } : { last: 0, behind: 1, cap: 1 });

/** Half the thickness at an end. */
export const endHalfM = (shape: Readonly<BilletShape>, end: PieceEnd): number => {
  const { last, cap } = endOf(shape, end);
  return (outlineOf(shape.section, last).thickM / 2) * cap;
};

/** Scales a section by `f` along the unit direction (nu, nv) and by `g` square to it. */
function scaleSection(section: Float32Array, i: number, [nu, nv]: readonly [number, number], f: number, g: number): void {
  for (let k = i * R * 2; k < (i + 1) * R * 2; k += 2) {
    const through = section[k]! * nu + section[k + 1]! * nv, across = section[k + 1]! * nu - section[k]! * nv;
    section[k] = f * through * nu - g * across * nv;
    section[k + 1] = f * through * nv + g * across * nu;
  }
}

/**
 * Rounds an end by `byM`: metal rolls back from the edge into the body behind it, which gets thicker by that much on each
 * side and shorter for it. A flat edge never gets wider. Only a point is as wide as it is thick, and stays so.
 */
function blunt(shape: BilletShape, end: PieceEnd, byM: number): void {
  const { last, behind, cap } = endOf(shape, end);
  const { thickM, wideM, thin, areaM2 } = outlineOf(shape.section, last);
  if (!(byM > 0 && thickM > 0)) return;
  const nextM = cap * thickM + 2 * byM;
  const thicker = nextM / (cap * thickM), wider = Math.max(1, nextM / (cap * wideM));
  // The taper of a tip fills up first, as far as the iron behind it goes.
  const filled = Math.min(Math.sqrt(thicker * wider), 1 / cap);
  const nextM2 = ((areaM2 * thicker * wider) / filled ** 2) * frustum(cap * filled);
  const dsM = (shape.ds[last]! * areaM2 * frustum(cap)) / nextM2;
  if (dsM < LEAST_DS_M) {
    // The end is used up: the slab behind it gives what is missing. When that has nothing left either, nothing more rolls back.
    const takenM = ((LEAST_DS_M - dsM) * nextM2) / outlineOf(shape.section, behind).areaM2;
    if (shape.ds[behind]! - takenM < LEAST_DS_M) return;
    shape.ds[behind]! -= takenM;
  }
  shape.ds[last] = Math.max(LEAST_DS_M, dsM);
  scaleSection(shape.section, last, thin, thicker / filled, wider / filled);
  if (cap < 1) shape.endScale = cap * filled;
}

/** The shape after `wear`; the same object when nothing happened. A tool that broke is cut by the caller. */
export function wornShape(shape: Readonly<BilletShape>, end: PieceEnd, wear: ToolWear): BilletShape {
  if (!(wear.dullM > 0 || wear.chipM > 0 || wear.mushroomM > 0 || Math.abs(wear.bendRad) > 0)) return shape as BilletShape;
  const next = copy(shape);
  const { last } = endOf(shape, end);
  if (wear.chipM > 0) next.ds[last] = Math.max(LEAST_DS_M, next.ds[last]! - wear.chipM);
  // A lost flake leaves about its own half behind as bluntness.
  blunt(next, end, wear.dullM + wear.chipM / 2);
  blunt(next, end === 'tip' ? 'tang' : 'tip', wear.mushroomM / 2);
  return bentShape(next, end === 'tip' ? N - 4 : 4, wear.bendRad);
}

/** The shape with a station bent the way it gives: about its thin side. */
export function bentShape(shape: Readonly<BilletShape>, station: number, rad: number): BilletShape {
  if (rad === 0) return shape;
  const { thin } = outlineOf(shape.section, station);
  const bend = shape.bend?.slice() ?? new Float32Array(N * 2);
  bend[2 * station]! += rad * thin[1];
  bend[2 * station + 1]! += rad * thin[0];
  return { ...shape, bend };
}

/** The shape with some of its bends opened to half of what they were. */
export function openedShape(shape: Readonly<BilletShape>, stations: readonly number[]): BilletShape {
  return shape.bend ? { ...shape, bend: shape.bend.map((rad, k) => (stations.includes(k >> 1) ? rad / 2 : rad)) } : shape;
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
