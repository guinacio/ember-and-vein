/** A tool that is struck: whether the blow goes on through it, bends it, spreads its head or snaps it (docs/06 §3.1). */
import type { PartQuality, ToolWear } from '../../contracts/tool';
import { otherEnd, workingEnd, edgeAt } from './edge';
import { within, type PieceReading } from './reading';
import { toughness01, yieldPa } from './strength';

/** What the struck half of a tool can carry. */
export interface StruckBody {
  /** Energy that snaps it, and that bends it (J). */
  snapsJ: number;
  bendsJ: number;
  headHV: number;
  headToughness01: number;
  headAreaM2: number;
  /** Share of a blow that goes into driving it: none for a blunt end, all for an even taper. */
  drives01: number;
}

/** Work to break soft clean iron across (J/m²): a sound wedge stands a little over a full blow of 90 J. */
const BREAK_J_M2 = 3.7e5;
/** Share of the plastic work a body stores before it stays bent. */
const BEND_SHARE = 0.2;

const drive = (radiusM: number, angleRad: number): number => {
  const enters = Math.min(1, Math.max(0, (0.005 - radiusM) / 0.003));
  // A taper of 2 to 20 degrees goes in. A steeper one springs back out, a parallel bar does not push the rock apart.
  const deg = (angleRad * 180) / Math.PI;
  return enters * Math.min(1, Math.max(0, deg / 2)) * Math.min(1, Math.max(0, (45 - deg) / 20));
};

export function struckBody(reading: PieceReading): StruckBody {
  const end = workingEnd(reading);
  // The rock holds the thin half. The half that stands out takes the blow.
  const out = within(reading, otherEnd(end), reading.lengthM / 2);
  const head = out[0]!;
  const edge = edgeAt(reading, end, 1);
  return {
    snapsJ: Math.min(...out.map((one) => BREAK_J_M2 * one.areaM2 * toughness01(one))),
    bendsJ: Math.min(...out.map((one) => BEND_SHARE * yieldPa(one.hv) * one.areaM2 * one.thickM)),
    headHV: head.hv, headToughness01: toughness01(head), headAreaM2: head.areaM2,
    drives01: drive(edge.radiusM, edge.angleRad),
  };
}

/** One wedge of a set: 24 mm wide and half as thick where it stands out. */
export function struckPart(quality: PartQuality): StruckBody {
  const areaM2 = 0.024 * 0.012;
  return {
    snapsJ: BREAK_J_M2 * areaM2 * quality.toughness01, bendsJ: BEND_SHARE * yieldPa(quality.hardnessHV) * areaM2 * 0.012,
    headHV: quality.hardnessHV, headToughness01: quality.toughness01, headAreaM2: areaM2, drives01: Math.max(0, 1 - 2 * (1 - quality.fit01)),
  };
}

export function strikeTool(body: StruckBody, energyJ: number): ToolWear {
  const wear: ToolWear = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };
  // Whichever comes first: tough iron gives before it breaks, brittle iron breaks before it gives.
  if (energyJ > body.snapsJ && body.snapsJ < body.bendsJ) return { ...wear, broke: 'body' };
  // A hard head does not spread. It throws a chip.
  if (body.headHV > 500 && energyJ > 400 * body.headToughness01) return { ...wear, broke: 'head' };
  if (energyJ > body.bendsJ) wear.bendRad = Math.min(0.5, (0.1 * energyJ) / body.bendsJ);
  // The spread is the blow's work over what the head's iron resists with.
  wear.mushroomM = (0.03 * energyJ) / (yieldPa(body.headHV) * Math.max(1e-5, body.headAreaM2));
  return wear;
}
