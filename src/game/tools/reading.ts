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
  /** Its turn against the station before (rad), both ways together, with sign from the larger one. */
  turnRad: number;
}

export interface PieceReading {
  stations: readonly PieceStation[];
  lengthM: number;
  /** Half the thickness left at each end: how round the edge there is (m). */
  endRadiusM: Readonly<Record<PieceEnd, number>>;
  eyes: readonly Eye[];
  composition: Composition;
}

export type Outline = Pick<PieceStation, 'thickM' | 'wideM' | 'thin' | 'areaM2' | 'cornerRad'>;

export function outlineOf(section: Float32Array, i: number): Outline {
  const u = (j: number) => section[(i * R + ((j + R) % R)) * 2]!, v = (j: number) => section[(i * R + ((j + R) % R)) * 2 + 1]!;
  let thickM = Infinity, wideM = 0, twice = 0, cornerRad = Math.PI, thinU = 0, thinV = 1;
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
    let next = j + 1;
    while (next < j + R && Math.hypot(u(next + 1) - u(next), v(next + 1) - v(next)) < 1e-7) next++;
    const nu = u(next + 1) - u(next), nv = v(next + 1) - v(next);
    cornerRad = Math.min(cornerRad, Math.PI - Math.abs(Math.atan2(eu * nv - ev * nu, eu * nu + ev * nv)));
  }
  const way = thinV < -1e-6 || (thinV < 1e-6 && thinU < 0) ? -1 : 1;
  return { thickM: Number.isFinite(thickM) ? thickM : 0, wideM, thin: [way * thinU, way * thinV], areaM2: Math.abs(twice) / 2, cornerRad };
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
    const tu = shape.bend?.[2 * i] ?? 0, tv = shape.bend?.[2 * i + 1] ?? 0;
    return {
      atM, ds, ...outlineOf(shape.section, i), turnRad: Math.hypot(tu, tv) * Math.sign(Math.abs(tu) > Math.abs(tv) ? tu : tv),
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

/** Total turn of the piece along its length (rad): a hook, a crank, a straight bar. */
export const turned = ({ stations }: PieceReading): number => Math.abs(stations.reduce((sum, one) => sum + one.turnRad, 0));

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
