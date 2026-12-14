/**
 * Round 4 playtest: what the anvil can know of the next blow before it lands, for the advice line (docs/17 §4.6).
 *
 * - `webUnderDie`: the thinnest section along the blow among the stations the die's contact length overlaps at the
 *   aim. That is the forge's own reach for a web driven through (`strike.ts`, the through rule), so the parting
 *   warning reads the web the blow can part, not only the station under the aim.
 * - `trialBlow`: one blow through the forge on a copy of the bar, and the guide's errors it would leave at a station.
 *   The forge is the measure of how far a blow goes; nothing here guesses at it.
 */
import type { BilletMaterialState, BilletShape, Pattern, StrikeInput } from '../../contracts/billet';
import { forge } from '../../forge';
import { extentAlong } from '../../forge/bench';
import { compareStation } from '../../forge/patterns';

/** The guide's errors at a station after a trial blow (m, current minus target, as `GuideNumbers`). */
export interface BlowTrial {
  thicknessErrM: number;
  widthErrM: number;
}

/**
 * The thinnest section along a blow at roll `rollRad` (m) among the stations whose slab overlaps a die `dieAlongM`
 * long centred at `atM`; Infinity off the bar.
 */
export function webUnderDie(shape: Readonly<BilletShape>, atM: number, dieAlongM: number, rollRad: number): number {
  const nu = -Math.sin(rollRad), nv = Math.cos(rollRad);
  let start = 0, thinnest = Infinity;
  for (let i = 0; i < shape.ds.length; i++) {
    const ds = shape.ds[i]!;
    if (Math.abs(start + ds / 2 - atM) < (dieAlongM + ds) / 2) {
      thinnest = Math.min(thinnest, extentAlong(shape as BilletShape, i, nu, nv));
    }
    start += ds;
  }
  return thinnest;
}

const copyShape = (shape: Readonly<BilletShape>): BilletShape => ({
  ...shape,
  ds: new Float32Array(shape.ds),
  section: new Float32Array(shape.section),
  offset: new Float32Array(shape.offset),
});

/**
 * `blow` struck on a copy of `shape` (the bar is left as it is), and what it leaves of the guide `pattern` at
 * `station`; null when the station lies outside the guide.
 */
export function trialBlow(
  shape: Readonly<BilletShape>,
  material: Readonly<BilletMaterialState>,
  blow: StrikeInput,
  carbonPct: number,
  pattern: Pattern,
  station: number,
): BlowTrial | null {
  const trial = copyShape(shape);
  forge.applyStrike(trial, material as BilletMaterialState, blow, carbonPct);
  const after = compareStation(trial, pattern, station);
  return after ? { thicknessErrM: after.thicknessErrM, widthErrM: after.widthErrM } : null;
}
