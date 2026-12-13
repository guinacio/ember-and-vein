/** Friction heats the surface shell, and snapshots report hardness (docs/11, the shared base for M1, M5 and M6). */
import { describe, expect, it } from 'vitest';
import { BILLET, TEMP_K } from '../src/contracts/constants';
import { stockSummary } from '../src/sim/geometry';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;

describe('friction', () => {
  it('heats only the stations it is given, surface before core', () => {
    const sim = createSimCore();
    const heatJ = new Float32Array(N);
    heatJ[N - 1] = 400;
    sim.handle({ type: 'friction', heatJ });
    const s = sim.snapshot();
    expect(s.surfaceK[N - 1]!).toBeGreaterThan(TEMP_K.ambient + 5);
    expect(s.coreK[N - 1]!).toBeCloseTo(TEMP_K.ambient, 6);
    expect(s.surfaceK[0]!).toBeCloseTo(TEMP_K.ambient, 6);
    // The surface heat soaks into the core over the next ticks.
    for (let k = 0; k < 30; k++) sim.step();
    expect(sim.snapshot().coreK[N - 1]!).toBeGreaterThan(TEMP_K.ambient + 0.5);
  });

  it('ignores a command of the wrong length and bad entries', () => {
    const sim = createSimCore();
    const before = sim.snapshot().surfaceK;
    sim.handle({ type: 'friction', heatJ: new Float32Array(N - 1).fill(500) });
    sim.handle({ type: 'friction', heatJ: new Float32Array(N).fill(NaN) });
    sim.handle({ type: 'friction', heatJ: new Float32Array(N).fill(-500) });
    sim.handle({ type: 'friction', heatJ: new Float32Array(N).fill(Infinity) });
    expect(sim.snapshot().surfaceK).toEqual(before);
  });
});

describe('hardness', () => {
  it('reports annealed hardness that rises with carbon and stays far below file-hard', () => {
    const sim = createSimCore();
    sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct: 0.2 });
    const mild = sim.snapshot().hardnessHRC;
    sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct: 0.8 });
    const high = sim.snapshot().hardnessHRC;
    expect(mild).toHaveLength(N);
    expect(high[0]!).toBeGreaterThan(mild[0]!);
    expect(Math.max(...high)).toBeLessThan(45);
  });
});
