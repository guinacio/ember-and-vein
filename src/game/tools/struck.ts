/** A tool that is struck: whether the blow goes on through it, bends it, spreads its head or snaps it (docs/06 §3.1). */
import { breaking, type PartQuality, type ToolWear } from '../../contracts/tool';
import { otherEnd, workingEnd, edgeAt } from './edge';
import { within, type PieceReading } from './reading';
import { toughness01, yieldPa } from './strength';

/** What the struck half of a tool can carry. */
export interface StruckBody {
  /** Energy that breaks a piece off its head, that snaps it further in, and that bends it (J). Tough iron never breaks. */
  headBreaksJ: number;
  snapsJ: number;
  bendsJ: number;
  headHV: number;
  headAreaM2: number;
  /** The thinnest place in it (m). */
  thickM: number;
  /** Share of a blow that goes into driving it: none for a blunt end, all for an even taper. */
  drives01: number;
}

/** Work to break brittle iron across, times what is left of its toughness (J/m²). */
const BREAK_J_M2 = 3.5e5;
/** A break this near the struck end is the head's (m). */
const HEAD_M = 0.015;
/** Share of the plastic work a body stores before it stays bent. */
const BEND_SHARE = 0.2;

const drive = (radiusM: number, angleRad: number): number => {
  const enters = Math.min(1, Math.max(0, (0.005 - radiusM) / 0.003));
  // A taper of 2 to 20 degrees goes in. A steeper one springs back out, a parallel bar does not push the rock apart.
  const deg = (angleRad * 180) / Math.PI;
  return enters * Math.min(1, Math.max(0, deg / 2)) * Math.min(1, Math.max(0, (45 - deg) / 20));
};

/** What breaks and what bends a body this thick and this tough, at one place in it. */
const limitsJ = (hv: number, tough01: number, areaM2: number, thickM: number) => ({
  breaksJ: BREAK_J_M2 * areaM2 * breaking(tough01),
  bendsJ: BEND_SHARE * yieldPa(hv) * areaM2 * thickM,
});

export function struckBody(reading: PieceReading): StruckBody {
  const end = workingEnd(reading);
  // The rock holds the thin half. The half that stands out takes the blow.
  const out = within(reading, otherEnd(end), reading.lengthM / 2);
  const head = out[0]!, headEnds = within(reading, otherEnd(end), HEAD_M).length;
  const edge = edgeAt(reading, end, 1);
  const limits = out.map((one) => limitsJ(one.hv, toughness01(one), one.areaM2, one.thickM));
  return {
    headBreaksJ: Math.min(...limits.slice(0, headEnds).map((one) => one.breaksJ)),
    snapsJ: Math.min(...limits.slice(headEnds).map((one) => one.breaksJ)), bendsJ: Math.min(...limits.map((one) => one.bendsJ)),
    headHV: head.hv, headAreaM2: head.areaM2,
    thickM: Math.min(...out.map((one) => one.thickM)),
    drives01: drive(edge.radiusM, edge.angleRad),
  };
}

/** One wedge of a set, where it stands out of the rock (m). */
const PART_M = { wide: 0.024, thick: 0.012 } as const;

/**
 * How well shaped a set is whose first wedge is this one: 1 drives fully, 0.5 not at all. A body thinner than a set's own
 * counts against it as well, so that a first which bends makes a set which bends. `struckPart` reads it back.
 */
export const partFit01 = ({ drives01, thickM }: StruckBody): number =>
  Math.max(0, Math.min(0.5 + drives01 / 2, (2 * thickM) / PART_M.thick - 1));

export function struckPart({ hardnessHV, toughness01: tough, fit01 }: PartQuality): StruckBody {
  const thickM = (PART_M.thick * (1 + fit01)) / 2, areaM2 = PART_M.wide * thickM;
  const { breaksJ, bendsJ } = limitsJ(hardnessHV, tough, areaM2, thickM);
  return {
    // One iron all through, and a wedge's body is the thinner part of it.
    headBreaksJ: Infinity, snapsJ: breaksJ, bendsJ,
    headHV: hardnessHV, headAreaM2: areaM2, thickM, drives01: Math.max(0, 2 * fit01 - 1),
  };
}

export function strikeTool(body: StruckBody, energyJ: number): ToolWear {
  const wear: ToolWear = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };
  // Whichever comes first: tough iron gives before it breaks, brittle iron breaks before it gives, at its weakest place.
  const breaksJ = Math.min(body.headBreaksJ, body.snapsJ);
  if (energyJ > breaksJ && breaksJ < body.bendsJ) return { ...wear, broke: body.headBreaksJ < body.snapsJ ? 'head' : 'body' };
  if (energyJ > body.bendsJ) wear.bendRad = Math.min(0.5, (0.1 * energyJ) / body.bendsJ);
  // The spread is the blow's work over what the head's iron resists with.
  wear.mushroomM = (0.03 * energyJ) / (yieldPa(body.headHV) * Math.max(1e-5, body.headAreaM2));
  return wear;
}
