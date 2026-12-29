/** The working end of a piece, and what the piece is good for, both read from its shape and its iron (docs/05 §6.2). */
import type { MiningTool } from '../../contracts/mining';
import type { PartQuality, ToolEdge } from '../../contracts/tool';
import { fromEnd, turned, within, type PieceEnd, type PieceReading } from './reading';
import { toughness01 } from './strength';

/** An edge is what the last few millimetres are. */
const EDGE_M = 0.008;
/** The taper behind it is measured over this much. */
const TAPER_M = 0.025;
/** No edge made by hand is keener. */
const KEENEST_M = 1e-4;

/** The end that does the work: the thinner one. */
export const workingEnd = ({ endRadiusM }: PieceReading): PieceEnd => (endRadiusM.tang < endRadiusM.tip * 0.98 ? 'tang' : 'tip');
export const otherEnd = (end: PieceEnd): PieceEnd => (end === 'tip' ? 'tang' : 'tip');

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

export function edgeAt(reading: PieceReading, end: PieceEnd, massKg: number): ToolEdge {
  const last = within(reading, end, EDGE_M);
  const endThickM = 2 * reading.endRadiusM[end];
  /** How far it opens from its end to here (rad). */
  const opens = (toM: number): number => {
    const behind = within(reading, end, toM), inner = behind.at(-1)!;
    const reachM = behind.reduce((sum, one) => sum + one.ds, 0) - inner.ds / 2;
    return 2 * Math.atan(Math.max(0, inner.thickM - endThickM) / 2 / Math.max(1e-3, reachM));
  };
  // A tapered last slab narrows across as well as through.
  const scale = last[0]!.thickM > 0 ? Math.min(1, endThickM / last[0]!.thickM) : 1;
  return {
    hardnessHV: mean(last.map((one) => one.hv)),
    toughness01: Math.min(...last.map(toughness01)),
    radiusM: Math.max(KEENEST_M, reading.endRadiusM[end]),
    // A wedge whose last blows left its point even is a wedge all the same: it opens further back.
    angleRad: Math.max(opens(TAPER_M), opens(reading.lengthM / 2)),
    widthM: Math.max(2e-3, last[0]!.wideM * scale),
    massKg,
  };
}

/** The edge of one of a set: as good as the first, and as well shaped. */
export const partEdge = ({ hardnessHV, toughness01: tough, fit01 }: PartQuality, massKg: number): ToolEdge => ({
  hardnessHV, toughness01: tough, radiusM: 0.0008 + 0.003 * (1 - fit01), angleRad: 0.2 + 0.4 * (1 - fit01), widthM: 0.024, massKg,
});

/** How much of its length has a side sharp enough to cut (0..1). A forged corner is square, and does not. */
export const edged01 = ({ stations, lengthM }: PieceReading): number =>
  stations.filter((one) => one.cornerRad < 1.05).reduce((sum, one) => sum + one.ds, 0) / lengthM;

/** So much of a turn makes a hook (rad), and no pick has one. */
const HOOK_RAD = 0.8;

/** A name only by shape. `was`: what it was called before it went to the forge. */
export function nameFor(reading: PieceReading, was?: string): string {
  const { stations, lengthM, endRadiusM, eyes } = reading;
  const end = workingEnd(reading);
  const byThickness = stations.map((one) => one.thickM).sort((a, b) => a - b);
  const bodyM = byThickness[Math.floor(byThickness.length * 0.7)]!;
  const endM = 2 * endRadiusM[end];
  const tapered = endM < 0.55 * bodyM;
  const bent = turned(reading);
  // The old pick is a pick for as long as there is a head to put a handle in.
  if (was === 'Pick' && lengthM > 0.2 && bent < HOOK_RAD) return 'Pick';
  if (eyes.some((eye) => eye.depth01 >= 1)) return lengthM > 0.25 && tapered && bent < HOOK_RAD ? 'Pick' : 'Strap hinge';
  const flat = stations.filter((one) => one.wideM > 2 * one.thickM).reduce((sum, one) => sum + one.ds, 0) / lengthM;
  const edged = edged01(reading);
  // Less than a hook, and it is a blade or a strap that wants straightening.
  if (flat > 0.4 && bent > HOOK_RAD) return edged > 0.15 || tapered ? 'Pruning hook' : 'Bracket';
  if (flat > 0.4 && edged > 0.2) return 'Knife';
  if (flat > 0.6 && bodyM < 0.0065 && lengthM > 0.2) return 'Flat spring';
  if (flat > 0.4 && lengthM > 0.2) return tapered ? 'Knife' : 'Strap';
  if (lengthM > 0.55 && bent > 0.15) return 'Pry bar';
  if (!tapered) return 'Bar';
  let taperM = 0;
  for (const one of fromEnd(reading, end)) {
    if (one.thickM > 0.9 * bodyM) break;
    taperM += one.ds;
  }
  if (lengthM < 0.24 && taperM > 0.5 * lengthM) return 'Wedge';
  if (within(reading, end, EDGE_M)[0]!.wideM > 1.6 * endM) return lengthM >= 0.18 ? 'Drill' : 'Chisel';
  return 'Gad';
}

/** The blades, by name. */
export const BLADES: readonly string[] = ['Knife', 'Short sword'];

/** A bar has come this near to its guide (`fit`) when the work under it is more than begun. */
const LIKE_ITS_GUIDE = 0.45;

/**
 * The guide the smith worked to names a piece better than its shape does, unless the shape is plainly something else. A pin
 * and a crank have the shape of a drawn bar, so there it goes by how near the guide it is.
 */
export function called(byShape: string, guide: string | null, guideFit01: number): string {
  if (!guide || byShape === 'Pick' || (byShape === 'Bar' && guideFit01 < LIKE_ITS_GUIDE)) return byShape;
  return BLADES.includes(guide) && !BLADES.includes(byShape) ? byShape : guide;
}

/** What a piece of this name does at rock. A chisel is a short drill, a gad a round wedge. Anything else is no use there. */
export const MINING_PIECES: Readonly<Record<string, MiningTool>> = {
  Pick: 'pick', Drill: 'drill', Chisel: 'drill', Wedge: 'wedge', Gad: 'wedge', 'Pry bar': 'bar',
};
export const MINING_THINGS: Readonly<Record<string, MiningTool>> = { sledge: 'sledge', hammer: 'hammer', pryBar: 'bar' };
