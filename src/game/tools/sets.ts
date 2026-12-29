/** Sets of small parts (docs/05 §6.1): the first is forged for real, and the rest are as good or as bad as it. */
import type { Composition } from '../../contracts/item';
import { PARTS } from '../../contracts/stuff';
import type { PartQuality } from '../../contracts/tool';
import { edgeAt, workingEnd } from './edge';
import type { PieceReading } from './reading';
import { partFit01, struckBody } from './struck';
import { toughness01 } from './strength';

/** The part a piece of this name is the first of. */
export const PART_OF: Readonly<Record<string, string>> = {
  Wedge: 'wedge', Feather: 'feather', Nail: 'nail', Bracket: 'bracket', 'Strap hinge': 'hinge', Strap: 'strap', Pin: 'pin', Crank: 'crank',
};

/** The numbers the whole set takes from its first one. `guideFit01`: how near it came to its guide. */
export function firstOf(reading: PieceReading, part: string, guideFit01: number): PartQuality {
  const { stations, composition } = reading;
  const edged = part === 'wedge';
  return {
    hardnessHV: edged ? edgeAt(reading, workingEnd(reading), 1).hardnessHV : stations.reduce((sum, one) => sum + one.hv, 0) / stations.length,
    toughness01: Math.min(...stations.map(toughness01)),
    // A wedge is judged by whether it drives. The others are only shapes.
    fit01: edged ? partFit01(struckBody(reading)) : guideFit01,
    ...composition,
  };
}

/** How many come out of this much iron, and what is left over (kg). At most one bar's worth. */
export function setFrom(part: string, ironKg: number): { count: number; leftKg: number } {
  const { massKg, perBar } = PARTS[part]!;
  const count = Math.min(perBar, Math.floor(ironKg / massKg + 1e-6));
  return { count, leftKg: ironKg - count * massKg };
}

/** Two lots of iron worked into one: every number by mass (docs/04 §1). */
export function mixed(a: Readonly<Composition>, aKg: number, b: Readonly<Composition>, bKg: number): Composition {
  const by = (key: keyof Composition) => (a[key] * aKg + b[key] * bKg) / (aKg + bKg);
  return { c: by('c'), s: by('s'), p: by('p'), slag: by('slag') };
}

/** So much of each, in percent, makes another iron of it. */
const OTHER_IRON: Readonly<Composition> = { c: 0.1, s: 0.03, p: 0.05, slag: 1.5 };
/** How far apart two irons are: over 1, a smith would not call them the same. */
export const unlike = (a: Readonly<Composition>, b: Readonly<Composition>): number =>
  Math.max(...(Object.keys(OTHER_IRON) as (keyof Composition)[]).map((key) => Math.abs(a[key] - b[key]) / OTHER_IRON[key]));
