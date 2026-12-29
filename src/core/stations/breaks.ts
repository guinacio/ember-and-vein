/**
 * Strike v2 phase C (docs/17 §4.5–4.7): what a blow's damage and parting do to the piece, carried out of the
 * forge's answer into effects. `game/breaking.ts` decides (the split gate and the words); this works out the facts it
 * asks for and, when the bar parts, the cut: keep the side in the tongs, drop the rest as an offcut.
 *
 * The cut is the forge's `sever`, applied through the same `remove` effect a trim or the saw uses, so the worker's
 * heat and damage, the finish, the holes and the tong bite all follow `source` as they do there.
 */
import type { StrikeResult } from '../../contracts/billet';
import type { StationEffect } from '../../contracts/station';
import type { Workpiece } from '../../contracts/workpiece';
import { meanArea, lengthM } from '../../forge/shape';
import { causeOf } from '../../forge/chemistry';
import { extentAlong } from '../../forge/bench';
import { sever, type Severance } from '../../forge/sever';
import { PART } from '../../forge/tuning';
import { breakLook, breakOutcome, BURNT_PARTS, type BreakFacts, type BreakLook, type BreakRemark } from '../../game/breaking';
import { HAMMERING } from '../../game/hammering';
import { VISE } from '../../game/stations/vise';

type OffcutEffect = Extract<StationEffect, { type: 'offcut' }>;
type RemoveEffect = Extract<StationEffect, { type: 'remove' }>;

/** The snapshot fields a break reads: each station's crack before the blow and its surface heat. */
export interface BreakSnapshot {
  crack: ArrayLike<number>;
  surfaceK: ArrayLike<number>;
  burn?: ArrayLike<number>;
}

export interface BreakStep {
  /** The bar parts: the offcut to drop, then the `remove` that shortens the bar, in that order. */
  cut: { offcut: OffcutEffect; remove: RemoveEffect } | null;
  /** The bar broke of itself, at this surface heat and with this look; null when it held or was cut through. */
  tore: { look: BreakLook; tempK: number } | null;
  /** What to say, as `breakOutcome` keys it, or null. */
  remark: BreakRemark | null;
}

/**
 * The least the tongs keep of a broken bar (m, from the held end): their bite and the aim's clearance of the jaws,
 * and never less than a severed piece the vise keeps. A break nearer the tongs is refused (docs/17 §4.5).
 */
export function minHeldM(fromEndM: number): number {
  return Math.max(VISE.minKeptM, fromEndM + HAMMERING.jawClearM);
}

/**
 * Where the bar parts at station `at`, metres from the tang: at the held-side face of the run of failed stations
 * that holds `at`, so all of the failed metal falls with the offcut and none is left on the kept end (review of
 * strike v2 C, item 1: a kept half with crack 1, or a web still under the parting thickness, parted again at every
 * blow there). `failed(i)` says whether station `i` belongs to the run; the walk starts at `at` and goes toward the
 * held end (`keep`). The cut falls on a station face, where `sever` is exact; with the tang kept a tapered end slab
 * falls whole. With the tang kept and station 0 failed (or the tip kept and the last) the cut is off the bar, and the
 * part is refused as too little to keep.
 */
export function partAtM(
  shape: Workpiece['shape'],
  at: number,
  keep: 'tang' | 'tip',
  failed: (i: number) => boolean = () => false,
): number {
  const n = shape.ds.length;
  let edge = at;
  if (keep === 'tang') while (edge > 0 && failed(edge - 1)) edge--;
  else while (edge < n - 1 && failed(edge + 1)) edge++;
  let face = 0;
  for (let i = 0; i < (keep === 'tang' ? edge : edge + 1); i++) face += shape.ds[i]!;
  return face;
}

/** The mean surface heat of the part of the bar past `atM` toward `end`, weighted by volume (K). */
function fallenHeatK(shape: Workpiece['shape'], surfaceK: ArrayLike<number>, atM: number, end: 'tang' | 'tip'): number {
  let start = 0, sum = 0, weight = 0;
  for (let i = 0; i < shape.ds.length; i++) {
    const stop = start + shape.ds[i]!;
    const len = end === 'tip' ? stop - Math.max(start, atM) : Math.min(stop, atM) - start;
    if (len > 0) {
      const w = meanArea(shape, i) * len;
      sum += w * surfaceK[i]!;
      weight += w;
    }
    start = stop;
  }
  return weight > 0 ? sum / weight : surfaceK[end === 'tip' ? shape.ds.length - 1 : 0]!;
}

/**
 * After a blow that landed: the facts `breakOutcome` reads, its answer, and the cut when the bar parts. `piece` is
 * the piece as the blow left it; `snapshot` the one the blow was struck with (before the worker heard of it).
 */
export function breakAfterStrike(
  piece: Readonly<Workpiece>,
  snapshot: BreakSnapshot,
  result: StrikeResult,
  realDamage: boolean,
  /** The blow's roll (`StrikeInput.rollRad`): its axis is what a web is measured along. */
  rollRad = 0,
): BreakStep {
  const { shape, grip } = piece;
  let crackBefore = 0, crackAfter = 0, cracked = -1;
  for (let i = 0; i < snapshot.crack.length; i++) {
    const c = snapshot.crack[i]!;
    crackBefore = Math.max(crackBefore, c);
    const after = Math.min(1, c + (result.damage?.[i] ?? 0));
    if (after > crackAfter) {
      crackAfter = after;
      cracked = i;
    }
  }
  const keep = grip.end;
  const fell: 'tang' | 'tip' = keep === 'tang' ? 'tip' : 'tang';
  // A trial cut where the bar parts: the forge's sever says whether there is a side to keep.
  let trial: Severance | null = null;
  let atM = NaN;
  if (result.partAt !== undefined && result.partCause !== undefined) {
    // The run that failed with the parted station: webs still under the parting thickness along the blow, or
    // stations this blow cracked through.
    const nu = -Math.sin(rollRad), nv = Math.cos(rollRad);
    const failed = result.partCause === 'through'
      ? (i: number) => extentAlong(shape, i, nu, nv) < PART.throughM
      : (i: number) => (snapshot.crack[i] ?? 0) + (result.damage?.[i] ?? 0) >= PART.fractureAt;
    atM = partAtM(shape, result.partAt, keep, failed);
    const out = sever(shape, atM, keep);
    if (!('blocked' in out) && out.keptM >= minHeldM(grip.fromEndM)) trial = out;
  }
  const facts: BreakFacts = {
    cause: result.partCause,
    realDamage,
    crackBefore,
    crackAfter,
    cold: result.cold,
    burnt: !!piece.composition && (snapshot.burn?.[result.partAt ?? 0] ?? 0) >= BURNT_PARTS,
    ...(piece.composition && cracked >= 0 ? { crackCause: causeOf(piece.composition, snapshot.surfaceK[cracked]!, true) } : {}),
    falls: fell === 'tip' ? 'tip' : 'tang end',
    keepable: trial !== null,
  };
  const outcome = breakOutcome(facts);
  if (!outcome.parts || !trial) return { cut: null, tore: null, remark: outcome.remark };
  const fallenM = lengthM(shape) - trial.keptM;
  const offcut: OffcutEffect = {
    type: 'offcut',
    atM,
    end: fell,
    lengthM: fallenM,
    areaM2: fallenM > 0 ? trial.removedM3 / fallenM : 0,
    tempK: fallenHeatK(shape, snapshot.surfaceK, atM, fell),
  };
  const look = breakLook(result.partCause!, facts.burnt);
  // A hot tear scales over as it opens: only a cold break shows bright metal.
  if (look && look !== 'flatCold') {
    delete trial.shape[keep === 'tang' ? 'trimmed' : 'trimmedTang'];
  }
  return {
    cut: { offcut, remove: { type: 'remove', shape: trial.shape, source: trial.source } },
    tore: look && { look, tempK: snapshot.surfaceK[result.partAt!]! },
    remark: outcome.remark,
  };
}
