/**
 * The natural blocks of the hill, worked out when they are asked for (docs/03 §2.1). Beds are numbered through each mass
 * of rock. In a bed the first joints run through, and the second set stops at them, as joints do.
 */
import type { Vec3 } from '../contracts/rock';
import { LAYERS, frame, inLens, layerOf, type Box, type Frame, type Hill, type Layer, type Mass } from './hill';
import { box, cut, solidOf, type Face, type Plane, type Solid } from './solid';
import { add, between, chance, cross, dot, scale, unit } from './vec';

/** A natural block, or a part of one that an old opening cut through. Everything about it follows from its numbers. */
export interface Piece {
  solid: Solid;
  planes: readonly Plane[];
}
export interface Cell {
  key: number;
  layer: Layer;
  /** Index of the layer in `LAYERS`. */
  row: number;
  /** Share of the volume that is ore. */
  ore01: number;
  wet01: number;
  /** How its cracks run, which bed it lies in, and that bed's thickness. */
  frame: Frame;
  bed: number;
  bedM: number;
  pieces: readonly Piece[];
}

interface Bed { from: number; to: number; row: number; cutRow: number; a: number; b: number }

/** Pieces smaller than this are dust the old miners swept away (m³). */
const SLIVER_M3 = 4e-4;
/** How far a joint may stand from its regular place, against the spacing; how far it leans; how far the second set runs askew. */
const SHIFT = 0.16, LEAN = 0.07, SKEW = 0.09;
const JOINTS = 512;
/** The most a joint strays from its line across the middle of the bed, by leaning and running askew. */
const ASKEW_M = 0.07;

function bedsOf(mass: Mass, m: number): Bed[] {
  const beds: Bed[] = [];
  let from = mass.fromM;
  for (const { layer, cutAs, toM } of mass.column) {
    const spaced = layerOf(cutAs ?? layer);
    const row = LAYERS.indexOf(layerOf(layer)), cutRow = LAYERS.indexOf(spaced);
    const thick: number[] = [];
    let sum = 0;
    while (sum < toM - from - spaced.bedM[0] / 2) sum += thick[thick.push(between(spaced.bedM, chance(m, beds.length + thick.length, 1))) - 1]!;
    // The beds of a row fill it exactly.
    const fit = (toM - from) / sum;
    for (const t of thick) {
      const k = beds.length;
      beds.push({ from, to: from + t * fit, row, cutRow, a: between(spaced.jointM, chance(m, cutRow, 2)), b: between(spaced.jointM, chance(m, k, 3)) });
      from += t * fit;
    }
    from = toM;
  }
  return beds;
}

/** The one cell of a trial. */
export const TRIAL = -1;
function trialCell({ layer: id, size }: NonNullable<Hill['trial']>): Cell {
  const layer = layerOf(id), [x, z, y] = size.map((v) => v / 2) as [number, number, number];
  const solid = box([-x, -y, -z], [x, y, z]);
  const kinds = ['jointA', 'jointA', 'bed', 'bed', 'jointB', 'jointB'] as const;
  const planes = solid.faces.map(({ n, loop }, i): Plane => ({ n, d: dot(n, loop[0]!), kind: kinds[i]!, bond: layer.bedBond }));
  return { key: TRIAL, layer, row: LAYERS.indexOf(layer), ore01: 0, wet01: 0, frame: frame(0, 0), bed: 0, bedM: size[2], pieces: [{ solid, planes }] };
}

export interface Cells {
  /** All cells whose solids may meet a box. Always the same objects for the same places. */
  near(min: Vec3, max: Vec3): Cell[];
  at(key: number): Cell | null;
}

export function createCells(hill: Hill): Cells {
  const beds = hill.masses.map(bedsOf);
  const known = new Map<number, Cell | null>();
  if (hill.trial) known.set(TRIAL, trialCell(hill.trial));

  /** Splits a solid by the old openings: what stays is all the rock beside them. */
  const beside = (piece: Piece, { min, max }: Box, bond: number): Piece[] => {
    const { solid } = piece;
    if ([0, 1, 2].some((i) => solid.min[i]! >= max[i]! || solid.max[i]! <= min[i]!)) return [piece];
    const out: Piece[] = [];
    let rest: Piece | null = piece;
    // Roof and floor first, so that they are cut from whole blocks.
    for (const [axis, side] of [[1, 1], [1, -1], [0, 1], [0, -1], [2, 1], [2, -1]] as const) {
      const n = [0, 1, 2].map((i) => (i === axis ? side : 0)) as unknown as Vec3;
      const d = side > 0 ? max[axis]! : -min[axis]!;
      const wall: Plane = { n: scale(n, -1), d: -d, kind: 'cut', bond }, inner: Plane = { n, d, kind: 'cut', bond };
      const planes: Plane[] = [...rest.planes, wall];
      const kept = cut(rest.solid, wall, planes.length - 1);
      if (kept && kept.volume > SLIVER_M3) out.push({ solid: kept, planes });
      const left: Solid | null = cut(rest.solid, inner, rest.planes.length);
      if (!left) return out;
      rest = { solid: left, planes: [...rest.planes, inner] };
    }
    return out;
  };

  /** Where the joints of a bed cross its middle: the first set through the bed, the second in the strip `i` between two of the first. */
  const jointA = (m: number, k: number, i: number) => {
    const bed = beds[m]![k]!;
    return (i + 0.5 + SHIFT * (2 * chance(m, bed.cutRow, i, 4) - 1)) * bed.a + 0.03 * (chance(m, k, i, 5) - 0.5);
  };
  const jointB = (m: number, k: number, i: number, j: number) => (j + chance(m, k, i, 6) + SHIFT * (2 * chance(m * 512 + k, i, j, 7) - 1)) * beds[m]![k]!.b;

  const make = (m: number, k: number, i: number, j: number, key: number): Cell | null => {
    const mass = hill.masses[m]!, bed = beds[m]![k]!, { u, v, w } = mass.frame, strip = m * 512 + k;
    const cutAs = LAYERS[bed.cutRow]!;
    const mid = (bed.from + bed.to) / 2, thick = (bed.to - bed.from) / 2;
    const at = (a: number, b: number, c: number): Vec3 => add(add(add(mass.origin, u, a), v, b), w, c);
    const sideA = [i - 1, i].map((n) => ({
      at: jointA(m, k, n), lean: LEAN * (2 * chance(m, k, n, 8) - 1), open01: chance(m, bed.cutRow, n, 9) < cutAs.clay01 ? 1 : 0, bond: between(cutAs.jointBond, chance(m, bed.cutRow, n, 15)),
    }));
    const a = (sideA[0]!.at + sideA[1]!.at) / 2;
    const sideB = [j, j + 1].map((n) => ({
      at: jointB(m, k, i, n), lean: LEAN * (2 * chance(strip, i, n, 10) - 1), skew: SKEW * (2 * chance(strip, i, n, 11) - 1),
      open01: chance(strip, i, n, 12) < cutAs.clay01 ? 1 : 0, bond: between(cutAs.jointBond, chance(strip, i, n, 16)),
    }));
    const middle = at(a, (sideB[0]!.at + sideB[1]!.at) / 2, mid);
    /** Corner: which bed, which of the first joints, which of the second. */
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
      const h = c & 4 ? thick : -thick, x = sideA[c & 1]!, y = sideB[(c >> 1) & 1]!;
      const pa = x.at - x.lean * h;
      return at(pa, y.at - y.lean * h - y.skew * (pa - a), mid + h);
    });
    const planes: Plane[] = [];
    const faces: Face[] = [];
    const side = (out: Vec3, kind: Plane['kind'], bond: number, open01: number, ...corners: [number, number, number, number]) => {
      const n = unit(out);
      const loop = corners.map((c) => p[c]!);
      faces.push({ plane: planes.length, n, loop: dot(cross(add(loop[1]!, loop[0]!, -1), add(loop[2]!, loop[0]!, -1)), n) > 0 ? loop : loop.reverse() });
      planes.push({ n, d: dot(n, p[corners[0]]!), kind, bond, ...(open01 ? { open01 } : {}) });
    };
    side(scale(w, -1), 'bed', cutAs.bedBond, 0, 0, 1, 3, 2);
    side(w, 'bed', cutAs.bedBond, 0, 4, 5, 7, 6);
    sideA.forEach((one, s) => side(scale(add(u, w, one.lean), s * 2 - 1), 'jointA', one.bond, one.open01, s, s + 2, s + 6, s + 4));
    sideB.forEach((one, s) => side(scale(add(add(v, w, one.lean), u, one.skew), s * 2 - 1), 'jointB', one.bond, one.open01, s * 2, s * 2 + 1, s * 2 + 5, s * 2 + 4));
    let solid = solidOf(faces);
    if (!solid) return null;
    // What it is goes by the whole block, wherever the hill ends or a fault cuts it.
    const lens = mass.lenses.find((one) => one.inside.includes(LAYERS[bed.row]!.id) && inLens(one, mass.frame, middle));
    const layer = lens ? layerOf(lens.layer) : LAYERS[bed.row]!;
    for (const bound of mass.bounds) {
      solid = cut(solid, bound, planes.length);
      if (!solid || solid.volume < SLIVER_M3) return null;
      planes.push(bound);
    }
    let pieces: Piece[] = [{ solid, planes }];
    for (const opening of hill.openings) pieces = pieces.flatMap((piece) => beside(piece, opening, cutAs.bedBond));
    return {
      key, layer, row: LAYERS.indexOf(layer), frame: mass.frame, bed: strip, bedM: bed.to - bed.from, pieces,
      ore01: layer.ore ? between(layer.ore.share, chance(key, 13)) : 0,
      wet01: hill.wet.some((one) => inLens(one, mass.frame, middle)) ? 0.7 + 0.3 * chance(key, 14) : 0,
    };
  };

  /** Masses, beds and joints of both sets in one whole number. */
  const at = (key: number): Cell | null => {
    let cell = known.get(key);
    if (cell !== undefined) return cell;
    const j = key % JOINTS, i = Math.floor(key / JOINTS) % JOINTS, k = Math.floor(key / JOINTS ** 2) % 512, m = Math.floor(key / JOINTS ** 2 / 512);
    cell = beds[m]?.[k] ? make(m, k, i - JOINTS / 2, j - JOINTS / 2, key) : null;
    known.set(key, cell);
    return cell;
  };

  /** The cells between two of the first joints of a bed, and where the second joints cross it, from the joint `-JOINTS / 2` on. */
  interface Strip { joints: (number | undefined)[]; cells: (Cell | null | undefined)[] }
  const strips = hill.masses.map((_, m) => beds[m]!.map((): { joints: (number | undefined)[]; strips: (Strip | undefined)[] } => ({ joints: [], strips: [] })));

  return {
    at,
    near(min, max) {
      const out: Cell[] = [];
      const middle = scale(add(min, max), 0.5), size = scale(add(max, min, -1), 0.5);
      hill.masses.forEach((mass, m) => {
        const { u, v, w } = mass.frame;
        const span = (axis: Vec3): [number, number] => {
          const at = dot(middle, axis) - dot(mass.origin, axis), r = Math.abs(axis[0]) * size[0] + Math.abs(axis[1]) * size[1] + Math.abs(axis[2]) * size[2];
          return [at - r, at + r];
        };
        const [w0, w1] = span(w), [u0, u1] = span(u), [v0, v1] = span(v);
        const column = beds[m]!;
        // Beds lie in order, so the first one is found by halving.
        let first = 0;
        for (let last = column.length; first < last;) {
          const k = (first + last) >> 1;
          if (column[k]!.to < w0) first = k + 1;
          else last = k;
        }
        for (let k = first; k < column.length && column[k]!.from <= w1; k++) {
          const bed = column[k]!, known = strips[m]![k]!;
          const jA = (i: number) => (known.joints[i + JOINTS / 2] ??= jointA(m, k, i));
          for (let i = Math.floor(u0 / bed.a - 0.8); i <= Math.ceil(u1 / bed.a + 0.8); i++) {
            if (jA(i - 1) - ASKEW_M >= u1 || jA(i) + ASKEW_M <= u0) continue;
            const { joints, cells } = (known.strips[i + JOINTS / 2] ??= { joints: [], cells: [] });
            const jB = (j: number) => (joints[j + JOINTS / 2] ??= jointB(m, k, i, j));
            for (let j = Math.floor(v0 / bed.b - 2.2); j <= Math.ceil(v1 / bed.b + 0.2); j++) {
              if (jB(j) - ASKEW_M > v1 || jB(j + 1) + ASKEW_M < v0) continue;
              let cell = cells[j + JOINTS / 2];
              if (cell === undefined) cells[j + JOINTS / 2] = cell = at(((m * 512 + k) * JOINTS + i + JOINTS / 2) * JOINTS + j + JOINTS / 2);
              if (!cell) continue;
              for (const { solid } of cell.pieces) if (solid.min[0] <= max[0] && solid.max[0] >= min[0] && solid.min[1] <= max[1] && solid.max[1] >= min[1] && solid.min[2] <= max[2] && solid.max[2] >= min[2]) {
                out.push(cell);
                break;
              }
            }
          }
        }
      });
      return out;
    },
  };
}
