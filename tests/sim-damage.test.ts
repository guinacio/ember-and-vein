/** Strike v2 phase C (docs/17 §4.2, §8): the worker keeps the forge's crack damage, and anneals incubation. */
import { describe, expect, it } from 'vitest';
import { BILLET, SIM, TEMP_K } from '../src/contracts/constants';
import { CRACK_SEEN } from '../src/game/breaking';
import { stockSummary } from '../src/sim/geometry';
import { SimEngine } from '../src/sim/simCore';
import { WORK } from '../src/sim/tuning';

const N = BILLET.stations;

const strainAt = (i: number, e: number) => {
  const strain = new Float32Array(N);
  strain[i] = e;
  return strain;
};

/** A worker with its bar held at `tempK` in still air, with `crack` along it. */
function bar(tempK: number, crack = 0): SimEngine {
  const sim = new SimEngine();
  sim.bar.surfaceK.fill(tempK);
  sim.bar.coreK.fill(tempK);
  sim.bar.crack.fill(crack);
  return sim;
}

/** `seconds` of ticks with the bar's heat pinned at `tempK` (so only the damage law moves). */
function hold(sim: SimEngine, tempK: number, seconds: number): void {
  for (let t = 0; t < Math.round(seconds / SIM.dt); t++) {
    sim.bar.surfaceK.fill(tempK);
    sim.bar.coreK.fill(tempK);
    sim.step();
  }
}

describe('the strike command\'s crackDelta', () => {
  it('is added to crack and clamped to 1', () => {
    const sim = bar(1200, 0.4);
    const delta = new Float32Array(N);
    delta[10] = 0.25;
    delta[11] = 0.9;
    delta[12] = Number.NaN;
    delta[13] = -0.2;
    sim.handle({ type: 'strike', strain: strainAt(10, 0.1), energyJ: 90, geometry: stockSummary(), crackDelta: delta });
    const crack = sim.snapshot().crack;
    expect(crack[10]).toBeCloseTo(0.65, 6);
    expect(crack[11]).toBe(1);
    // Not a number, or negative: ignored.
    expect(crack[12]).toBeCloseTo(0.4, 6);
    expect(crack[13]).toBeCloseTo(0.4, 6);
    expect(crack[20]).toBeCloseTo(0.4, 6);
  });

  it('replaces the old cold-crack law; absent, the old law runs as before', () => {
    // Below faint red the old law cracks a struck station at every blow.
    const strain = strainAt(30, 0.05);
    const geometry = stockSummary();
    const old = bar(TEMP_K.ambient), forged = bar(TEMP_K.ambient);
    for (let n = 0; n < 11; n++) {
      old.handle({ type: 'strike', strain, energyJ: 60, geometry });
      forged.handle({ type: 'strike', strain, energyJ: 60, geometry, crackDelta: new Float32Array(N) });
    }
    // The old law, as tests/sim.test.ts pins it: below faint red each blow of 0.05 adds at least 4 × 0.05.
    expect(old.snapshot().crack[30]!).toBeGreaterThan(0.2);
    expect(forged.snapshot().crack[30]).toBe(0);
    // Work hardening and the plastic heat are the same either way: only the crack law moved.
    expect(forged.snapshot().workHardening[30]).toBe(old.snapshot().workHardening[30]);
    expect(forged.snapshot().surfaceK[30]).toBe(old.snapshot().surfaceK[30]);
  });

  it('a crackDelta of the wrong length is ignored, and the old law stays off', () => {
    const sim = bar(TEMP_K.ambient, 0.1);
    sim.handle({ type: 'strike', strain: strainAt(30, 0.05), energyJ: 60, geometry: stockSummary(), crackDelta: new Float32Array(3).fill(0.5) });
    expect(sim.snapshot().crack[30]).toBeCloseTo(0.1, 6);
  });
});

describe('incubation anneals; a crack does not (docs/17 §4.2)', () => {
  it('the worker\'s threshold is the one the game shows cracks from', () => {
    expect(WORK.crackSeen).toBe(CRACK_SEEN);
  });

  it('under 0.3, damage anneals above 1000 K with work hardening\'s time constant', () => {
    const sim = bar(1100, 0.2);
    hold(sim, 1100, WORK.recoveryTauS);
    expect(sim.snapshot().crack[20]).toBeCloseTo(0.2 * Math.exp(-1), 3);
    hold(sim, 1100, 5 * WORK.recoveryTauS);
    expect(sim.snapshot().crack[20]!).toBeLessThan(0.002);
  });

  it('below the recrystallisation heat it stays', () => {
    const sim = bar(950, 0.2);
    hold(sim, 950, 10);
    expect(sim.snapshot().crack[20]).toBeCloseTo(0.2, 6);
  });

  it('from 0.3 up it never falls, however hot and however long', () => {
    for (const crack of [CRACK_SEEN, 0.5, 1]) {
      const sim = bar(1300, crack);
      hold(sim, 1300, 30);
      expect(sim.snapshot().crack[20]).toBeCloseTo(crack, 6);
    }
  });
});
