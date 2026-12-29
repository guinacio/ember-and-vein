/**
 * Dressing ore by hand (docs/04 §3): lumps broken on a flat stone, the pale waste and the brassy pyrite thrown out, and
 * the clay swirled off in the stream. An ore's state is all in its `OreMake`, so a heap can be left half done.
 */
import type { OreMake } from '../../contracts/item';

export const DRESSING = {
  /** What is broken at a time (kg), and into how many lumps. */
  spreadKg: 6,
  lumps: 3,
  /** Of a lump's waste rock, what shows as pale pieces: a quarter of the heap's, since the last lumps come from a cleaner one; of its sulphur, what shows as brassy ones. */
  paleShare: 0.27,
  brassShare: 0.4,
  /** Pyrite is 53 % sulphur, 47 % iron. Below this no piece is big enough to see (kg a lump). */
  pyriteS: 0.53,
  seenKg: 0.004,
  /** What a swirl takes: waste, and the clay and damp that hold it together. */
  washSilica: 0.35,
  washRest: 0.12,
  /** Where the clay begins to lift, and where the ore goes too. */
  liftsAt: 0.3,
  carriesAt: 0.78,
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export type Bit = 'lump' | 'ore' | 'pale' | 'brass' | 'dust';
export interface Piece {
  id: number;
  is: Bit;
  massKg: number;
  /** Of it (kg). */
  fe: number;
  silica: number;
  s: number;
  p: number;
  /** Blows it has had: a lump takes one or two, and what is walnut-sized goes to dust under more. */
  size01: number;
}
/** What lies on the stone. */
export interface Spread {
  pieces: Piece[];
  nextId: number;
  roasted01: number;
  washed: boolean;
}

/** Share of a heap still in lumps, from its mean size. */
export const unbroken01 = (ore: Readonly<OreMake>): number => clamp01((ore.size01 - 0.5) / 0.5);

const piece = (id: number, is: Bit, size01: number, massKg: number, ore: Readonly<OreMake>): Piece => ({
  id, is, size01, massKg, fe: (ore.fe * massKg) / 100, silica: (ore.silica * massKg) / 100, s: (ore.s * massKg) / 100, p: (ore.p * massKg) / 100,
});

/** The next lumps from the heap. Only what is still unbroken comes onto the stone. */
export function layOut(massKg: number, ore: Readonly<OreMake>): Spread {
  const kg = Math.min(DRESSING.spreadKg, massKg * unbroken01(ore));
  const pieces = Array.from({ length: DRESSING.lumps }, (_, id) => piece(id, 'lump', 1, kg / DRESSING.lumps, ore));
  return { pieces, nextId: DRESSING.lumps, roasted01: ore.roasted01, washed: ore.washed };
}

/** A hammer blow on one piece. A lump falls into walnuts and shows its waste; a walnut goes to dust. */
export function crack(spread: Spread, id: number, energy01: number): Spread {
  const hit = spread.pieces.find((one) => one.id === id);
  if (!hit || energy01 < 0.25) return spread;
  const rest = spread.pieces.filter((one) => one.id !== id);
  let { nextId } = spread;
  const add = (one: Omit<Piece, 'id'>) => void rest.push({ ...one, id: nextId++ });
  if (hit.is !== 'lump') {
    add({ ...hit, is: hit.is === 'ore' ? 'dust' : hit.is, size01: 0.1 });
    return { ...spread, pieces: rest, nextId };
  }
  const pale = spread.washed ? 0 : hit.silica * DRESSING.paleShare;
  const brassS = hit.s * DRESSING.brassShare * (1 - spread.roasted01);
  const brass = brassS / DRESSING.pyriteS >= DRESSING.seenKg ? brassS / DRESSING.pyriteS : 0;
  if (pale > 0) add({ is: 'pale', size01: 0.5, massKg: pale, fe: 0, silica: pale, s: 0, p: 0 });
  if (brass > 0) add({ is: 'brass', size01: 0.5, massKg: brass, fe: brass - brassS, silica: 0, s: brassS, p: 0 });
  const fe = hit.fe - (brass > 0 ? brass - brassS : 0), s = hit.s - (brass > 0 ? brassS : 0);
  const walnuts = 2;
  for (let i = 0; i < walnuts; i++) {
    // A full swing spatters some of it to dust.
    add({ is: 'ore', size01: 0.5 - 0.15 * Math.max(0, energy01 - 0.8) / 0.2, massKg: (hit.massKg - pale - brass) / walnuts, fe: fe / walnuts, silica: (hit.silica - pale) / walnuts, s: s / walnuts, p: hit.p / walnuts });
  }
  return { ...spread, pieces: rest, nextId };
}

/** One piece is thrown out. */
export function throwOut(spread: Spread, id: number): { spread: Spread; gone: Piece | null } {
  const gone = spread.pieces.find((one) => one.id === id) ?? null;
  return { spread: { ...spread, pieces: spread.pieces.filter((one) => one !== gone) }, gone };
}

/** The heap with what is on the stone swept back into it; `takenKg` of it was laid out. */
export function sweepBack(massKg: number, ore: Readonly<OreMake>, takenKg: number, spread: Spread): { massKg: number; ore: OreMake } {
  const u = unbroken01(ore);
  // The heap's broken and unbroken parts have the same make-up on average, so what was laid out leaves the rest as it was.
  const left = massKg - takenKg;
  const sizeLeft = left > 0 ? 0.5 + (0.5 * Math.max(0, massKg * u - takenKg)) / left : 0.5;
  const base = ore.size01 < 0.5 ? ore.size01 : sizeLeft;
  const sum = { massKg: left, fe: (ore.fe * left) / 100, silica: (ore.silica * left) / 100, s: (ore.s * left) / 100, p: (ore.p * left) / 100, size: base * left };
  for (const one of spread.pieces) {
    for (const key of ['massKg', 'fe', 'silica', 's', 'p'] as const) sum[key] += one[key];
    sum.size += one.size01 * one.massKg;
  }
  const pct = (kg: number) => (100 * kg) / sum.massKg;
  return { massKg: sum.massKg, ore: { ...ore, fe: pct(sum.fe), silica: pct(sum.silica), s: pct(sum.s), p: pct(sum.p), size01: sum.size / sum.massKg } };
}

/** Swirling a basket of ore in the water. */
export interface Wash {
  speed01: number;
  /** Clay and light waste gone, 0..1. */
  clean01: number;
  /** Ore that went with it, 0..1. */
  lost01: number;
}
export const startWash: Wash = { speed01: 0, clean01: 0, lost01: 0 };
export function stepWash({ speed01, clean01, lost01 }: Wash, swirling: boolean, dtS: number, size01: number): Wash {
  const speed = clamp01(speed01 + (swirling ? 0.55 : -0.7) * dtS);
  const lifts = clamp01((speed - DRESSING.liftsAt) / (DRESSING.carriesAt - DRESSING.liftsAt));
  // Dust floats off long before walnuts do.
  const carries = Math.max(0, speed - DRESSING.carriesAt) / (1 - DRESSING.carriesAt) + (size01 < 0.3 ? 0.4 * lifts : 0);
  return { speed01: speed, clean01: 1 - (1 - clean01) * Math.exp(-0.22 * lifts * dtS), lost01: 1 - (1 - lost01) * Math.exp(-0.05 * carries * dtS) };
}
/** The water runs clear at the end. */
export const runsClear = ({ clean01 }: Wash): boolean => clean01 > 0.85;
/** The ore as it comes out of the basket. Lifted out before the water is clear, the clay settles in it again; what went over the rim is gone. */
export function washed(massKg: number, ore: Readonly<OreMake>, wash: Wash): { massKg: number; ore: OreMake } {
  const keep = 1 - wash.lost01, clean = ore.washed || !runsClear(wash) ? 0 : wash.clean01;
  const of = (pct: number, gone = 0) => (pct / 100) * massKg * keep * (1 - gone);
  const fe = of(ore.fe), silica = of(ore.silica, DRESSING.washSilica * clean), s = of(ore.s), p = of(ore.p);
  const rest = of(100 - ore.fe - ore.silica - ore.s - ore.p);
  // Clay is what neither iron nor its oxygen is.
  const clay = Math.max(0, rest - 0.43 * fe) * DRESSING.washRest * clean;
  const left = fe + silica + s + p + rest - clay;
  const pct = (kg: number) => (100 * kg) / left;
  return { massKg: left, ore: { ...ore, fe: pct(fe), silica: pct(silica), s: pct(s), p: pct(p), washed: ore.washed || runsClear(wash) } };
}
