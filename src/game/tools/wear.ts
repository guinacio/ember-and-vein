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
  return bentShape(next, bendsAt(end), wear.bendRad);
}

/** A little behind its working end, where the rock lets go of it, a tool gives. */
const bendsAt = (end: PieceEnd): number => (end === 'tip' ? N - 4 : 4);

/** What shows of use at a working end. */
export interface EndState {
  /** Half its thickness: how round the edge is (m). */
  halfM: number;
  /** The bend that has added up behind it, the way it is thin (rad). */
  bentRad: number;
}
export function endState(shape: Readonly<BilletShape>, end: PieceEnd): EndState {
  const at = bendsAt(end), { thin } = outlineOf(shape.section, at);
  return { halfM: endHalfM(shape, end), bentRad: shape.bend ? Math.abs(shape.bend[2 * at]! * thin[1] + shape.bend[2 * at + 1]! * thin[0]) : 0 };
}

/** What two blows did, as if one had done it all. */
export const addWear = (a: Readonly<ToolWear>, b: Readonly<ToolWear>): ToolWear => {
  const broke = b.broke ?? a.broke;
  return { dullM: a.dullM + b.dullM, chipM: a.chipM + b.chipM, bendRad: a.bendRad + b.bendRad, mushroomM: a.mushroomM + b.mushroomM, ...(broke ? { broke } : {}) };
};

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

export const BROKE_WORDS: Readonly<Record<NonNullable<ToolWear['broke']>, string>> = {
  head: 'A piece of the head flew off.', edge: 'The edge has broken off.', body: 'It has snapped.',
};
/** The worst first. A tool gets there by one hard blow or by a hundred that bend it a hair each. */
const BENT = [[0.15, 'It is badly bent. It wants straightening at the anvil.'], [0.02, 'It has taken a bend.']] as const;
const DULLED = [[0.0045, 'The point has rolled over. It hardly bites.'], [0.003, 'The edge is blunt.']] as const;

/** What the player sees of a tool, when `wear` has taken it past a mark. Null: nothing new. */
export function wearWords(before: EndState, after: EndState, wear: ToolWear): { text: string; how: 'dulled' | 'chipped' | 'bent' | 'headSpread' } | null {
  if (wear.chipM > 2e-4) return { text: 'A flake is gone from the edge. It is too brittle for this.', how: 'chipped' };
  for (const [rad, text] of BENT) if (before.bentRad < rad && after.bentRad >= rad) return { text, how: 'bent' };
  for (const [m, text] of DULLED) if (before.halfM < m && after.halfM >= m) return { text, how: 'dulled' };
  return wear.mushroomM > 2e-4 ? { text: 'The head is spreading.', how: 'headSpread' } : null;
}
