/** What a tool rule needs to know of a forged piece, measured from the piece itself: nothing here is a label. */
import type { BilletShape } from '../../contracts/billet';
import { BILLET } from '../../contracts/constants';
import type { Composition, PieceAtRest } from '../../contracts/item';
import type { Eye } from '../../contracts/workpiece';
import type { Metal } from './strength';

const N = BILLET.stations;
const R = BILLET.radial;

export type PieceEnd = 'tang' | 'tip';

export interface PieceStation extends Metal {
  /** Along the bar from the tang to the middle of the slab, and its length (m). */
  atM: number;
  ds: number;
  /** The least width of the outline, and its width square to that (m). */
  thickM: number;
  wideM: number;
  /** The unit direction (u, v) of the least width. Of the two ways along it, the one toward +v; toward +u if it lies along u. */
  thin: readonly [u: number, v: number];
  areaM2: number;
  /** The sharpest corner of the outline (rad): a right angle on bar stock, a fine one on a bevelled blade. */
  cornerRad: number;
  /** Width of the flat left on that corner (m). */
  flatM: number;
  /** The unit direction (u, v) along the width toward its sharper side; [0, 0] when both sides are as sharp. */
  edgeTo: readonly [u: number, v: number];
  /** Its turn against the station before (rad): how much toward +u, and how much toward +v. */
  turn: readonly [u: number, v: number];
}

export interface PieceReading {
  stations: readonly PieceStation[];
  lengthM: number;
  /** Half the thickness left at each end: how round the edge there is (m). */
  endRadiusM: Readonly<Record<PieceEnd, number>>;
  eyes: readonly Eye[];
  composition: Composition;
}

/** A flat narrower than this is the end of an edge, not a face with a corner on each side (m). No wheel grinds one away. */
const EDGE_FLAT_M = 3e-4;

/** The two sides of a blade are as sharp when their corners are within this (rad). */
const AS_SHARP_RAD = 0.15;

type Outline = Omit<PieceStation, keyof Metal | 'atM' | 'ds' | 'turn'>;
interface Side {
  eu: number;
  ev: number;
  length: number;
  /** Where it ends. */
  u: number;
  v: number;
}

/** The sharpest corner between two faces of an outline, given by its sides in order. `thin`: the direction of its least width. */
function sharpestCorner(sides: readonly Side[], [nu, nv]: readonly [number, number]): Pick<Outline, 'cornerRad' | 'flatM' | 'edgeTo'> {
  const n = sides.length;
  let cornerRad = Math.PI, flatM = 0;
  const along = ({ u, v }: Side) => u * nv - v * nu;
  const middle = (Math.min(...sides.map(along)) + Math.max(...sides.map(along))) / 2;
  /** The sharpest on each side of the middle of the width. */
  const by = [Math.PI, Math.PI] as [below: number, above: number];
  for (let j = 0; j < n; j++) {
    const a = sides[j]!;
    let next = j + 1, overM = 0;
    // A longer run of short sides is a face or a round, whatever it is divided into.
    while (next < j + n - 1 && overM + sides[next % n]!.length < EDGE_FLAT_M) overM += sides[next++ % n]!.length;
    const b = sides[next % n]!;
    const rad = Math.PI - Math.abs(Math.atan2(a.eu * b.ev - a.ev * b.eu, a.eu * b.eu + a.ev * b.ev));
    if (rad < cornerRad) [cornerRad, flatM] = [rad, overM];
    const side = along(a) > middle ? 1 : 0;
    by[side] = Math.min(by[side], rad);
  }
  const way = Math.abs(by[1] - by[0]) < AS_SHARP_RAD ? 0 : by[1] < by[0] ? 1 : -1;
  return { cornerRad, flatM, edgeTo: [way * nv, -way * nu] };
}

export function outlineOf(section: Float32Array, i: number): Outline {
  const u = (j: number) => section[(i * R + ((j + R) % R)) * 2]!, v = (j: number) => section[(i * R + ((j + R) % R)) * 2 + 1]!;
  let thickM = Infinity, wideM = 0, twice = 0, thinU = 0, thinV = 1;
  const sides: Side[] = [];
  for (let j = 0; j < R; j++) {
    const eu = u(j + 1) - u(j), ev = v(j + 1) - v(j);
    twice += u(j) * v(j + 1) - u(j + 1) * v(j);
    const length = Math.hypot(eu, ev);
    if (length < 1e-7) continue;
    let far = 0, low = Infinity, high = -Infinity;
    for (let k = 0; k < R; k++) {
      far = Math.max(far, (eu * (v(k) - v(j)) - ev * (u(k) - u(j))) / length);
      const along = (eu * u(k) + ev * v(k)) / length;
      low = Math.min(low, along);
      high = Math.max(high, along);
    }
    // A convex outline is thinnest square to one of its sides.
    if (far < thickM) [thickM, wideM, thinU, thinV] = [far, high - low, -ev / length, eu / length];
    sides.push({ eu, ev, length, u: u(j + 1), v: v(j + 1) });
  }
  const way = thinV < -1e-6 || (thinV < 1e-6 && thinU < 0) ? -1 : 1;
  const thin = [way * thinU, way * thinV] as const;
  return { thickM: Number.isFinite(thickM) ? thickM : 0, wideM, thin, areaM2: Math.abs(twice) / 2, ...sharpestCorner(sides, thin) };
}

export interface Measured {
  shape: Readonly<BilletShape>;
  rest: Readonly<PieceAtRest>;
  eyes?: readonly Eye[] | undefined;
  composition: Composition;
  /** Vickers hardness of each station cold, from its structure and carbon. The phosphorus is in it already. */
  hv: ArrayLike<number>;
}

export function readPiece({ shape, rest, eyes = [], composition, hv }: Measured): PieceReading {
  const { bar, phases } = rest;
  let lengthM = 0;
  const stations = Array.from({ length: N }, (_, i): PieceStation => {
    const ds = shape.ds[i]!;
    const atM = lengthM + ds / 2;
    lengthM += ds;
    return {
      // A turn about u leans toward +v, and one about v toward +u.
      atM, ds, ...outlineOf(shape.section, i), turn: [shape.bend?.[2 * i + 1] ?? 0, shape.bend?.[2 * i] ?? 0],
      hv: hv[i]!, grain: phases?.grain[i] ?? 1, crack: bar.crack[i]!, burn: bar.burn[i]!, p: composition.p, slag: composition.slag,
    };
  });
  return {
    stations, lengthM, eyes, composition,
    endRadiusM: { tang: stations[0]!.thickM / 2, tip: (stations[N - 1]!.thickM / 2) * (shape.endScale ?? 1) },
  };
}

/** The stations from one end inwards. */
export const fromEnd = ({ stations }: PieceReading, end: PieceEnd): PieceStation[] => (end === 'tip' ? [...stations].reverse() : [...stations]);

/** The turn of the whole piece along its length (rad), toward +u and toward +v. */
export const turnOf = ({ stations }: PieceReading): [u: number, v: number] =>
  stations.reduce<[number, number]>(([u, v], { turn }) => [u + turn[0], v + turn[1]], [0, 0]);

/** How much of a turn that is, whichever way (rad): a hook, a crank, a straight bar. */
export const turned = (reading: PieceReading): number => Math.hypot(...turnOf(reading));

/** Stations that begin within `m` of an end; always at least one. */
export function within(reading: PieceReading, end: PieceEnd, m: number): PieceStation[] {
  const out: PieceStation[] = [];
  let at = 0;
  for (const one of fromEnd(reading, end)) {
    if (out.length && at >= m) break;
    out.push(one);
    at += one.ds;
  }
  return out;
}
