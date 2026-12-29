/** The Journey's way into a piece of iron: reading it, breaking it, and the shapes of things that were made before the player came. */
import type { BilletShape } from '../../contracts/billet';
import { BILLET, STEELS, TEMP_K } from '../../contracts/constants';
import type { Composition, HeapItem, NewItem, Origin, PieceAtRest, PieceItem, PieceRecord, Where } from '../../contracts/item';
import type { SteelPhases } from '../../contracts/sim';
import type { Eye, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { sever } from '../../forge/sever';
import { remapHoles } from '../../game/holes';
import { readPiece, type PieceReading } from '../../game/tools/reading';
import { PHOSPHORUS_HV } from '../../game/tools/strength';
import { createPhases, hvCoarse, PHASE_FIELDS, stationHV, type PhaseState } from '../../sim/phases';
import { newPiece, remapFinish } from '../workpiece';

const N = BILLET.stations;
const R = BILLET.radial;
/** A broken-off end this long is a bar like any other (docs/04 §8.5). */
const BAR_M = 0.1;
const IRON_KG_M3 = 7850;

export const compositionOf = ({ composition, steel }: Readonly<Workpiece>): Composition =>
  composition ?? { c: STEELS[steel].carbonPct, s: 0, p: 0, slag: 0 };

const readings = new WeakMap<object, PieceReading>();
/** Read from the shape, the structure and the make-up. The same object for the same piece. */
export function reading(item: Readonly<Pick<PieceItem, 'piece' | 'rest'>>): PieceReading {
  const kept = readings.get(item);
  if (kept) return kept;
  const { piece, rest } = item;
  const composition = compositionOf(piece);
  const hv = Array.from({ length: N }, (_, i) =>
    (rest.phases ? stationHV(rest.phases as unknown as PhaseState, i, composition.c) : hvCoarse(composition.c)) + PHOSPHORUS_HV * composition.p);
  const read = readPiece({ shape: piece.shape, rest, eyes: piece.eyes, composition, hv });
  readings.set(item, read);
  return read;
}

/** The same piece out of other iron: forged to the same shape, and cooled the same way. */
export function madeOf({ piece, rest }: Readonly<Pick<PieceItem, 'piece' | 'rest'>>, composition: Composition): Pick<PieceItem, 'piece' | 'rest'> {
  const { phases } = rest;
  const harderHV = hvCoarse(composition.c) - hvCoarse(compositionOf(piece).c);
  return { piece: { ...piece, composition }, rest: { ...rest, ...(phases ? { phases: { ...phases, softHV: phases.softHV.map((hv) => hv + harderHV) } } : {}) } };
}

// ---------------------------------------------------------------- breaking

const follow = <T extends Float32Array>(values: T, source: Uint8Array): Float32Array => Float32Array.from(source, (from) => values[from]!);

function restOf(rest: PieceAtRest, source: Uint8Array): PieceAtRest {
  const { bar, phases } = rest;
  const each = <T extends object>(of: T): T => Object.fromEntries(Object.entries(of).map(([key, values]) => [key, follow(values as Float32Array, source)])) as T;
  return { ...rest, bar: each(bar), ...(phases ? { phases: each<SteelPhases>(phases) } : {}) };
}

function side(item: Readonly<PieceItem>, atM: number, keep: 'tang' | 'tip'): Pick<PieceItem, 'piece' | 'rest'> | null {
  const cut = sever(item.piece.shape, atM, keep);
  if ('blocked' in cut) return null;
  const { shape, source } = cut;
  const { bend } = item.piece.shape;
  if (bend) {
    // The turn belongs to the first of the slabs a station was divided into.
    shape.bend = Float32Array.from({ length: 2 * N }, (_, k) => {
      const i = k >> 1;
      return i > 0 && source[i] === source[i - 1] ? 0 : bend[2 * source[i]! + (k & 1)]!;
    });
  }
  const { eyes, holes, ...piece } = item.piece;
  const whole = eyes?.flatMap((eye) => {
    const station = source.indexOf(eye.station);
    return station < 0 ? [] : [{ ...eye, station }];
  });
  const drilled = holes && remapHoles(holes, item.piece.shape, shape, source);
  return {
    piece: {
      ...piece, shape, surface: { finish: remapFinish(piece.surface.finish, source) }, grip: { ...newPiece().grip },
      ...(whole?.length ? { eyes: whole } : {}), ...(drilled?.length ? { holes: drilled } : {}),
    },
    rest: restOf(item.rest, source),
  };
}

export interface Broken {
  kept: Pick<PieceItem, 'piece' | 'rest'>;
  /** The other half: a bar if it is long enough, else scrap. */
  other: Omit<PieceItem, 'id' | 'where'> | Omit<HeapItem, 'id' | 'where'>;
}

/** Two halves at a station, the longer one kept. Null: there is not enough on one side to break off. */
export function broken(item: Readonly<PieceItem>, station: number): Broken | null {
  const { shape } = item.piece;
  const total = forge.lengthM(shape);
  let atM = 0;
  for (let i = 0; i < station; i++) atM += shape.ds[i]!;
  const longer = atM > total / 2 ? 'tang' : 'tip';
  const kept = side(item, atM, longer), other = side(item, atM, longer === 'tang' ? 'tip' : 'tang');
  if (!kept || !other) return null;
  if (forge.lengthM(other.piece.shape) >= BAR_M) return { kept, other: { kind: 'piece', ...other, name: 'Bar', record: structuredClone(item.record) } };
  return {
    kept,
    other: {
      kind: 'heap', stuff: 'scrap', massKg: forge.volumeM3(other.piece.shape) * IRON_KG_M3, iron: { ...compositionOf(item.piece) },
      ...(item.piece.origin ? { origin: { ...item.piece.origin } } : {}),
    },
  };
}

// ---------------------------------------------------------------- old iron

/** Width and thickness along a piece, from the tang (0) to the tip (1), as straight lines between knots (m). */
export type Outline = readonly (readonly [at: number, widthM: number, thickM: number])[];

export function shaped(lengthM: number, outline: Outline): BilletShape {
  const shape = forge.createStock({ lengthM, widthM: 1, thicknessM: 1 });
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const j = Math.max(1, outline.findIndex(([at]) => at >= t));
    const [a, b] = [outline[j - 1]!, outline[j]!];
    const f = (t - a[0]) / (b[0] - a[0]);
    for (let k = i * R; k < (i + 1) * R; k++) {
      shape.section[2 * k]! *= a[1] + (b[1] - a[1]) * f;
      shape.section[2 * k + 1]! *= a[2] + (b[2] - a[2]) * f;
    }
  }
  return shape;
}

export interface OldPiece {
  name: string;
  shape: BilletShape;
  composition: Composition;
  origin?: Origin;
  eyes?: Eye[];
  /** Crack by station, for a piece that failed. */
  crack?: (i: number) => number;
  /** Hardness by place, 0 the tang to 1 the tip (HV, before what phosphorus adds). Left out: as soft as it cooled. */
  hv?: (t: number) => number;
}

/** A structure of this hardness, as a file would find it. */
function hardened(carbonPct: number, hv: (t: number) => number): SteelPhases {
  const phases = createPhases(N, carbonPct);
  phases.softHV.forEach((_, i) => void (phases.softHV[i] = hv((i + 0.5) / N)));
  return Object.fromEntries(PHASE_FIELDS.map((key) => [key, Float32Array.from(phases[key])])) as unknown as SteelPhases;
}

/** A piece that has lain cold for years, scaled all over. */
export function oldPiece({ name, shape, composition, origin, eyes, crack = () => 0, hv }: OldPiece, atH: number, where: Where): Extract<NewItem, { kind: 'piece' }> {
  const all = (value: number) => new Float32Array(N).fill(value);
  const record: PieceRecord = { blows: 0, heats: 0, hottestK: TEMP_K.ambient, quenches: [], dressings: 0, uses: {} };
  return {
    kind: 'piece', name, where, record,
    piece: { ...newPiece(), shape, composition, ...(origin ? { origin } : {}), ...(eyes ? { eyes } : {}) },
    rest: {
      atH,
      ...(hv ? { phases: hardened(composition.c, hv) } : {}),
      bar: {
        surfaceK: all(TEMP_K.ambient), coreK: all(TEMP_K.ambient), scale01: all(0.6), workHardening: all(0),
        crack: Float32Array.from({ length: N }, (_, i) => crack(i)), burn: all(0),
      },
    },
  };
}

/** Bent evenly between two stations: the flat way, or in the plane of its width. */
const bent = (shape: BilletShape, way: 'flat' | 'edgewise', from: number, to: number, rad: number): BilletShape => {
  shape.bend = new Float32Array(2 * N);
  for (let i = from; i < to; i++) shape.bend[2 * i + (way === 'flat' ? 0 : 1)] = rad / (to - from);
  return shape;
};

/** The four broken things, each with the flaw its owner does not know about (docs/06 §3). */
export const BROKEN: Readonly<Record<'alden' | 'mara' | 'miller' | 'corin', () => Omit<OldPiece, 'name'>>> = {
  alden: () => ({ shape: shaped(0.09, [[0, 0.026, 0.026], [1, 0.025, 0.016]]), composition: { c: 0.06, s: 0.02, p: 0.32, slag: 2 }, origin: { ore: 'bogIron' } }),
  mara: () => ({
    shape: bent(shaped(0.24, [[0, 0.016, 0.01], [0.3, 0.02, 0.007], [1, 0.018, 0.003]]), 'edgewise', 24, 44, 1.6),
    composition: { c: 0.05, s: 0.02, p: 0.05, slag: 1.5 },
  }),
  miller: () => ({
    shape: bent(shaped(0.26, [[0, 0.034, 0.009], [1, 0.026, 0.009]]), 'flat', 30, 38, 1.2), composition: { c: 0.08, s: 0.13, p: 0.03, slag: 1.8 },
    eyes: [{ station: 4, along01: 0.5, axisRad: Math.PI / 2, acrossM: 0, lengthM: 0.016, widthM: 0.014, depth01: 1 }],
    crack: (i) => (i >= 31 && i <= 36 ? 0.85 : 0),
  }),
  corin: () => ({ shape: shaped(0.42, [[0, 0.02, 0.004], [1, 0.02, 0.0035]]), composition: { c: 0.35, s: 0.02, p: 0.04, slag: 6.5 }, crack: (i) => (i > 14 ? 0.75 : 0.1) }),
};
