/** Seeded heat-treatment paths that drive `SimEngine` the way a smith would, tick by tick (docs/13 §7). */
import type { BilletGeometrySummary } from '../../src/contracts/billet';
import { BILLET, STEELS, TEMP_K } from '../../src/contracts/constants';
import type { Medium } from '../../src/contracts/sim';
import { stockSummary } from '../../src/sim/geometry';
import { SimEngine } from '../../src/sim/simCore';

const N = BILLET.stations;

/** A flat blade section, `widthM` × `thicknessM`, 0.3 m long. */
export function bladeSummary(widthM = 0.03, thicknessM = 0.004): BilletGeometrySummary {
  return {
    ds: new Float32Array(N).fill(0.3 / N),
    area: new Float32Array(N).fill(widthM * thicknessM),
    perimeter: new Float32Array(N).fill(2 * (widthM + thicknessM)),
  };
}

export function newBar(steel: keyof typeof STEELS, geometry: BilletGeometrySummary = stockSummary()): SimEngine {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry, carbonPct: STEELS[steel].carbonPct });
  return sim;
}

/** The whole bar in a medium (the tongs end too, so every station follows the same path). */
export function place(sim: SimEngine, medium: Medium, plunge: 'edge' | 'flat' = 'edge'): void {
  sim.handle({ type: 'placement', placement: { medium, from01: 0, to01: 1, airSpeed: 0, plunge } });
}

export const meanSurfaceK = (sim: SimEngine) => sim.bar.surfaceK.reduce((a, b) => a + b, 0) / sim.bar.n;
export const run = (sim: SimEngine, seconds: number) => {
  for (let k = Math.round(seconds / 0.05); k > 0; k--) sim.step();
};

/** Light the fire and let it settle at a steady pumping rate. */
export function lightFire(sim: SimEngine, flow01 = 0.7): void {
  sim.handle({ type: 'ignite' });
  sim.handle({ type: 'airflow', flow01 });
  place(sim, 'air');
  run(sim, 40);
}

/** Bring the bar to `targetK` and hold it there for `holdS`, pulling it in and out of the coals. */
export function soak(sim: SimEngine, targetK: number, holdS: number, limitS = 600): void {
  let t = 0;
  while (meanSurfaceK(sim) < targetK) {
    place(sim, 'hearth');
    sim.step();
    if ((t += 0.05) > limitS) throw new Error(`never reached ${targetK} K (at ${meanSurfaceK(sim).toFixed(0)} K)`);
  }
  for (let k = Math.round(holdS / 0.05); k > 0; k--) {
    place(sim, meanSurfaceK(sim) < targetK ? 'hearth' : 'air');
    sim.step();
  }
}

/** Leave it in a medium until the surface is below `belowK` (then a little longer). */
export function coolIn(sim: SimEngine, medium: Medium, belowK = 320, plunge: 'edge' | 'flat' = 'edge', limitS = 900): void {
  place(sim, medium, plunge);
  if (medium === 'oil') belowK = Math.max(belowK, 350); // the pot is warm
  let t = 0;
  while (Math.max(...sim.bar.surfaceK, ...sim.bar.coreK) > belowK) {
    sim.step();
    if ((t += 0.05) > limitS) throw new Error(`still at ${meanSurfaceK(sim).toFixed(0)} K after ${limitS} s in ${medium}`);
  }
  run(sim, 1);
}

/** Lay it on the temper plate until the mean oxide film reaches `oxide01`, then dip it in water. */
export function temperTo(sim: SimEngine, oxide01: number, limitS = 900): void {
  place(sim, 'plate');
  let t = 0;
  while (mean(sim.snapshot().oxide01) < oxide01) {
    run(sim, 0.25);
    if ((t += 0.25) > limitS) throw new Error(`oxide stuck at ${mean(sim.snapshot().oxide01).toFixed(2)}`);
  }
  coolIn(sim, 'water');
}

export const mean = (values: ArrayLike<number>) => Array.from(values).reduce((a, b) => a + b, 0) / values.length;
/** Hardness of the middle stations (away from the ends' extra cooling). */
export const midHRC = (sim: SimEngine) => mean(sim.snapshot().hardnessHRC.slice(16, 32));
export const ambient = TEMP_K.ambient;
