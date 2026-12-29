/** The worker's commands of the base game: the masonry's fire, the draught, and hours that pass at once. */
import { describe, expect, it } from 'vitest';
import { FINISHED_HEARTH, RUINED_HEARTH, type HearthCurve } from '../src/contracts/building';
import { SIM, STOCK } from '../src/contracts/constants';
import type { SimCommand, SimRestore } from '../src/contracts/sim';
import { forge } from '../src/forge';
import { ironHardness } from '../src/forge/chemistry';
import { createSimCore } from '../src/sim/simCore';

const geometry = forge.summarize(forge.createStock(STOCK));
const N = geometry.ds.length;
function core(...commands: SimCommand[]) {
  const sim = createSimCore();
  sim.handle({ type: 'reset', geometry, carbonPct: 0.7 });
  for (const command of commands) sim.handle(command);
  return sim;
}
const run = (sim: ReturnType<typeof core>, seconds: number) => {
  for (let t = 0; t < seconds / SIM.dt; t++) sim.step();
  return sim.snapshot();
};
/** A bar at `tempK` all through, austenite if it is that hot. */
const hotBar = (tempK: number, iron = {}): SimCommand => {
  const all = (value: number) => new Float32Array(N).fill(value);
  const { phases } = core().snapshot();
  const state: SimRestore = {
    geometry, carbonPct: 0.7, hearth: { lit: true, fire01: 1, bedK: 1600, plateK: 500 }, ...iron,
    bar: { surfaceK: all(tempK), coreK: all(tempK), scale01: all(0), workHardening: all(0), crack: all(0), burn: all(0) },
    phases: { ...phases, austenite: all(tempK > 1050 ? 1 : 0), peakAustenite: all(tempK > 1050 ? 1 : 0) },
  };
  return { type: 'restore', state };
};

describe('the masonry sets the fire', () => {
  const bed = (curve?: HearthCurve) => {
    const sim = core({ type: 'ignite' }, ...(curve ? [{ type: 'hearth', curve } as const] : []), { type: 'airflow', flow01: 0.7 });
    return run(sim, 90).bedK;
  };
  it('the finished hearth is Free forge\'s, to the last bit, and the ruin\'s is cooler', () => {
    expect(bed(FINISHED_HEARTH)).toBe(bed());
    expect(bed(RUINED_HEARTH)).toBeLessThan(bed() - 200);
    expect(bed(RUINED_HEARTH)).toBeGreaterThan(1200);
  });
  it('a curve that is none is not taken', () => {
    expect(bed({ embersK: NaN, peakK: 1, rawAir: -1 })).toBe(bed());
  });
});

it.each([[1250, 1050], [900, 780]])('the ruin cools a bar a fifth faster, from %i to %i K', (from, to) => {
  /** Seconds in the room's air for the hottest of a bar to fall that far. */
  const seconds = (gain: number) => {
    const sim = core(hotBar(from), { type: 'draught', gain });
    let t = 0;
    for (; Math.max(...sim.snapshot().surfaceK) > to; t += 5 * SIM.dt) for (let k = 0; k < 5; k++) sim.step();
    return t;
  };
  expect(seconds(1) / seconds(1.2)).toBeCloseTo(1.2, 1);
});

it('a draughty room cools a bar faster, and no gain is no change', () => {
  const after = (gain?: number) => Math.max(...run(core(hotBar(1200), ...(gain === undefined ? [] : [{ type: 'draught', gain } as const])), 20).surfaceK);
  expect(after(1)).toBe(after());
  expect(after(2)).toBeLessThan(after() - 5);
  expect(after(-3)).toBe(after());
});

describe('rest', () => {
  it('nine hours at once end as nine single hours, and as cold as the room', () => {
    const once = core(hotBar(1250), { type: 'rest', hours: 9 }).snapshot();
    const nine = core(hotBar(1250), ...Array.from({ length: 9 }, () => ({ type: 'rest', hours: 1 }) as const)).snapshot();
    expect(nine.surfaceK).toEqual(once.surfaceK);
    expect(nine.phases).toEqual(once.phases);
    expect(nine.bedK).toBeCloseTo(once.bedK, 6);
    expect(Math.max(...once.surfaceK)).toBeLessThan(294);
    // A lit fire is banked under its ash, not out.
    expect(once.lit).toBe(true);
    expect(once.bedK).toBeCloseTo(FINISHED_HEARTH.embersK, 0);
  });
  it('a bar left red cools soft: no martensite, and as hard as it came from the rack', () => {
    const { phases, hardnessHRC } = core(hotBar(1250), { type: 'rest', hours: 2 }).snapshot();
    expect(Math.max(...phases.martensite)).toBe(0);
    expect(Math.max(...phases.austenite)).toBeLessThan(0.02);
    expect(Math.max(...hardnessHRC)).toBeLessThan(35);
  });
});

it('phosphorus hardens plain iron by about 40 HV for each 0.1 %, and clean iron not at all', () => {
  const hrc = (p?: number) => Math.max(...core(hotBar(293, p === undefined ? {} : ironHardness({ c: 0.05, s: 0, p, slag: 0 }))).snapshot().hardnessHRC);
  expect(ironHardness({ c: 0.05, s: 0, p: 0.1, slag: 0 }).phosphorusHV).toBeCloseTo(40, 9);
  expect(hrc(0)).toBe(hrc());
  expect(hrc(0.3)).toBeGreaterThan(hrc() + 5);
});
