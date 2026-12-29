/** Sets of small parts (docs/05 §6.1): the first is forged for real, and the rest are as good or as bad as it. */
import { PARTS } from '../../contracts/stuff';
import type { PartQuality } from '../../contracts/tool';
import { edgeAt, workingEnd } from './edge';
import type { PieceReading } from './reading';
import { struckBody } from './struck';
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
    fit01: edged ? 0.5 + struckBody(reading).drives01 / 2 : guideFit01,
    ...composition,
  };
}

/** How many come out of this much iron, and what is left over (kg). At most one bar's worth. */
export function setFrom(part: string, ironKg: number): { count: number; leftKg: number } {
  const { massKg, perBar } = PARTS[part]!;
  const count = Math.min(perBar, Math.floor(ironKg / massKg + 1e-6));
  return { count, leftKg: ironKg - count * massKg };
}
