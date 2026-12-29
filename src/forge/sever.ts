/**
 * Cutting the bar through and keeping one side: the saw at the vise (M6) and a break at the anvil (strike v2 phase C,
 * docs/17 §4.5). Pure and deterministic. Moved out of `bench.ts`, so the anvil's break does not reach into the bench.
 */
import type { BilletShape } from '../contracts/billet';
import { bendThrough } from './spine';
import { at, lengthM, N, R, volumeM3 } from './shape';

export interface Severance {
  shape: BilletShape;
  /** Old station each new station came from (`remove.source`); edges keep their slots. */
  source: Uint8Array;
  removedM3: number;
  keptM: number;
}

/**
 * Why a cut was refused, for a caller that acts on it rather than saying it: `offBar`, the cut is not inside the bar;
 * `taper`, it falls inside the tapered end slab; `tooLittle`, the kept side has nothing left to resample.
 */
export type SeverRefusal = 'offBar' | 'taper' | 'tooLittle';

/** A refused cut: the words the saw says, and the reason. */
export interface SeverBlocked {
  blocked: string;
  refusal: SeverRefusal;
}

const REFUSALS: Record<SeverRefusal, string> = {
  offBar: 'Move the saw onto the bar',
  taper: 'Saw clear of the taper',
  tooLittle: 'Too little left to keep',
};

const refuse = (refusal: SeverRefusal): SeverBlocked => ({ blocked: REFUSALS[refusal], refusal });

/**
 * Cuts the bar through at `atM` and keeps one side, resampled over all N stations: the longest kept spans are
 * split, and each child keeps its parent's section. The kept volume is exact: a slab the cut passes through is
 * shortened, not interpolated. Keeping the tang side drops a taper at the tip and marks the new tip face trimmed;
 * keeping the tip side marks the new tang face (`trimmedTang`).
 */
export function sever(original: BilletShape, atM: number, keep: 'tang' | 'tip'): Severance | SeverBlocked {
  const total = lengthM(original);
  if (!Number.isFinite(atM) || atM <= 0 || atM >= total) return refuse('offBar');
  const [from, to] = keep === 'tang' ? [0, atM] : [atM, total];
  // A cut inside a taper would need a partial frustum; refuse it so the kept volume stays exact.
  if (original.endScale !== undefined && atM > total - original.ds[N - 1]! + 1e-9) return refuse('taper');
  const spans: { i: number; len: number }[] = [];
  let start = 0;
  for (let i = 0; i < N; i++) {
    const end = start + original.ds[i]!;
    const len = Math.min(end, to) - Math.max(start, from);
    if (len > 1e-9) spans.push({ i, len });
    start = end;
  }
  // A taper is one frustum; keeping it whole keeps its volume exact.
  const keepsTaper = keep === 'tip' && original.endScale !== undefined && spans.at(-1)?.i === N - 1
    && Math.abs(spans.at(-1)!.len - original.ds[N - 1]!) < 1e-9;
  const count = spans.map(() => 1);
  for (let n = count.length; n < N; n++) {
    let longest = -1;
    for (let k = 0; k < spans.length; k++) {
      if (keepsTaper && k === spans.length - 1) continue;
      if (longest < 0 || spans[k]!.len / count[k]! > spans[longest]!.len / count[longest]!) longest = k;
    }
    if (longest < 0) return refuse('tooLittle');
    count[longest]!++;
  }
  const shape: BilletShape = {
    ds: new Float32Array(N), offset: new Float32Array(N * 2), section: new Float32Array(N * R * 2),
    cutEdges: original.cutEdges ? new Uint8Array(N * R) : undefined,
    trimmed: keep === 'tang' ? true : original.trimmed,
    trimmedTang: keep === 'tip' ? true : original.trimmedTang,
    endScale: keepsTaper ? original.endScale : undefined,
    endBias: keepsTaper ? original.endBias : undefined,
  };
  if (shape.cutEdges === undefined) delete shape.cutEdges;
  if (shape.endScale === undefined) { delete shape.endScale; delete shape.endBias; }
  if (shape.trimmed === undefined) delete shape.trimmed;
  if (shape.trimmedTang === undefined) delete shape.trimmedTang;
  const source = new Uint8Array(N);
  let dst = 0;
  spans.forEach(({ i, len }, k) => {
    for (let part = 0; part < count[k]!; part++, dst++) {
      source[dst] = i;
      shape.ds[dst] = len / count[k]!;
      shape.offset.set(original.offset.subarray(i * 2, i * 2 + 2), dst * 2);
      shape.section.set(original.section.subarray(at(i, 0), at(i + 1, 0)), at(dst, 0));
      if (original.cutEdges) shape.cutEdges!.set(original.cutEdges.subarray(i * R, (i + 1) * R), dst * R);
    }
  });
  const bend = bendThrough(original, source);
  if (bend) shape.bend = bend;
  return { shape, source, removedM3: Math.max(0, volumeM3(original) - volumeM3(shape)), keptM: to - from };
}
