/** A greedy smith for tests: one-blow lookahead at a constant working heat, to measure what a guide can reach. */
import type { BilletMaterialState, BilletShape, HammerKind } from '../../src/contracts/billet';
import { BILLET, STOCK } from '../../src/contracts/constants';
import { forge } from '../../src/forge';

const N = BILLET.stations;

export const hotState = (tempK = 1200): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK),
  coreK: new Float32Array(N).fill(tempK),
  workHardening: new Float32Array(N),
});

export function cloneShape(shape: BilletShape): BilletShape {
  return {
    ...shape,
    ds: new Float32Array(shape.ds),
    section: new Float32Array(shape.section),
    offset: new Float32Array(shape.offset),
  };
}

export interface Blow { atM: number; rollRad: number; energyJ: number; hammer: HammerKind }

/** Every blow the smith may choose: station centres, flat and on edge, face and peen, three weights. */
export function candidateBlows(shape: BilletShape, from = 0, stride = 1, energies: readonly number[] = [15, 30, 60, 90]): Blow[] {
  const blows: Blow[] = [];
  let x = 0;
  for (let i = 0; i < N; i++) {
    const mid = x + shape.ds[i]! / 2;
    x += shape.ds[i]!;
    if (i < from || i % stride) continue;
    for (const rollRad of [0, Math.PI / 2]) {
      for (const hammer of ['face', 'peen'] as const) {
        for (const energyJ of energies) blows.push({ atM: mid, rollRad, energyJ, hammer });
      }
    }
  }
  return blows;
}

/**
 * Strike the best blow (the one that leaves `score` highest) until none improves it or `maxBlows` is used.
 * Returns the shape and the score history.
 */
export function greedySmith(
  score: (shape: BilletShape) => number,
  opts: { maxBlows?: number; from?: number; stride?: number; energies?: readonly number[]; tempK?: number; shape?: BilletShape } = {},
) {
  const state = hotState(opts.tempK);
  let shape = opts.shape ?? forge.createStock(STOCK);
  let best = score(shape);
  const history = [best];
  for (let n = 0; n < (opts.maxBlows ?? 200); n++) {
    let pick: { shape: BilletShape; score: number } | null = null;
    for (const blow of candidateBlows(shape, opts.from, opts.stride, opts.energies)) {
      const trial = cloneShape(shape);
      forge.applyStrike(trial, state, blow, STOCK.carbonPct);
      const s = score(trial);
      if (s > best + 1e-9 && (!pick || s > pick.score)) pick = { shape: trial, score: s };
    }
    if (!pick) break;
    shape = pick.shape;
    best = pick.score;
    history.push(best);
  }
  return { shape, score: best, history };
}
