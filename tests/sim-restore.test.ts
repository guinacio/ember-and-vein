/** The worker resumes a saved bar and hearth, and refuses bad saved values (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import { BILLET, STOCK, TEMP_K } from '../src/contracts/constants';
import type { SimRestore } from '../src/contracts/sim';
import { stockSummary } from '../src/sim/geometry';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;
const filled = (value: number) => new Float32Array(N).fill(value);

function saved(overrides: Partial<SimRestore> = {}): SimRestore {
  return {
    geometry: stockSummary(),
    carbonPct: STOCK.carbonPct,
    bar: {
      surfaceK: filled(1200),
      coreK: filled(1150),
      scale01: filled(0.4),
      workHardening: filled(0.2),
      crack: filled(0.1),
      burn: filled(0.05),
    },
    hearth: { lit: true, fire01: 0.8, bedK: 1400 },
    ...overrides,
  };
}

describe('sim restore', () => {
  it('resumes the saved bar and hearth in a new generation', () => {
    const sim = createSimCore();
    const before = sim.snapshot();
    sim.handle({ type: 'restore', state: saved() });
    const after = sim.snapshot();
    expect(after.generation).toBe(before.generation + 1);
    expect(after.surfaceK[10]).toBeCloseTo(1200);
    expect(after.coreK[10]).toBeCloseTo(1150);
    expect(after.scale01[10]).toBeCloseTo(0.4);
    expect(after.workHardening[10]).toBeCloseTo(0.2);
    expect(after.crack[10]).toBeCloseTo(0.1);
    expect(after.burn[10]).toBeCloseTo(0.05);
    expect(after).toMatchObject({ lit: true, bedK: 1400 });
    expect(after.fire01).toBeCloseTo(0.8);
  });

  it('keeps fresh values where the save is malformed', () => {
    const sim = createSimCore();
    const bad = saved();
    bad.bar.surfaceK = new Float32Array(3).fill(1200); // wrong length
    bad.bar.coreK[4] = Number.NaN;
    bad.bar.crack[5] = 7; // out of range
    sim.handle({ type: 'restore', state: bad });
    const s = sim.snapshot();
    expect(s.surfaceK[0]).toBe(TEMP_K.ambient);
    expect(s.coreK[4]).toBe(TEMP_K.ambient);
    expect(s.coreK[3]).toBeCloseTo(1150);
    expect(s.crack[5]).toBe(1);
  });

  it('an unlit save has no fire', () => {
    const sim = createSimCore();
    sim.handle({ type: 'restore', state: saved({ hearth: { lit: false, fire01: 0.9, bedK: 1500 } }) });
    expect(sim.snapshot()).toMatchObject({ lit: false, fire01: 0, bedK: TEMP_K.ambient });
  });

  it('a lit fire keeps burning after restore', () => {
    const sim = createSimCore();
    sim.handle({ type: 'restore', state: saved() });
    sim.handle({ type: 'airflow', flow01: 0.7 });
    for (let i = 0; i < 40; i++) sim.step();
    expect(sim.snapshot().fire01).toBeGreaterThan(0.5);
  });
});

describe('command count', () => {
  it('counts every command the core handles, so the client can tell a snapshot has seen them all', () => {
    const sim = createSimCore();
    expect(sim.snapshot().handled).toBe(0);
    sim.handle({ type: 'ignite' });
    sim.handle({ type: 'airflow', flow01: 0.5 });
    sim.handle({ type: 'restore', state: saved() });
    sim.step();
    expect(sim.snapshot().handled).toBe(3);
  });
});
