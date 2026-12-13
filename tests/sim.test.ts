import { describe, expect, it } from 'vitest';
import { BILLET, burnPointK, IMMERSION_FROM, SIM, STOCK, TEMP_K } from '../src/contracts/constants';
import type { Medium, SimCommand, SimCore, SimSnapshot } from '../src/contracts/sim';
import { stockSummary } from '../src/sim/geometry';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;
const TIP = N - 1;
const TANG = 0;
const LOG = process.env.SIM_LOG === '1';

function log(...args: unknown[]): void {
  if (LOG) console.log(...args);
}

function place(sim: SimCore, medium: Medium, airSpeed = 0): void {
  sim.handle({ type: 'placement', placement: { medium, from01: IMMERSION_FROM[medium], to01: 1, airSpeed } });
}

function run(sim: SimCore, seconds: number): void {
  const ticks = Math.round(seconds / SIM.dt);
  for (let i = 0; i < ticks; i++) sim.step();
}

/** Steps until `done` or the time limit; returns elapsed seconds, or Infinity. */
function runUntil(sim: SimCore, limitS: number, done: (s: SimSnapshot) => boolean): number {
  const ticks = Math.round(limitS / SIM.dt);
  for (let i = 1; i <= ticks; i++) {
    sim.step();
    if (done(sim.snapshot())) return i * SIM.dt;
  }
  return Infinity;
}

/** A lit hearth held at the given flow until the bed settles. */
function hotHearth(flow01 = 0.7): SimCore {
  const sim = createSimCore();
  sim.handle({ type: 'ignite' });
  sim.handle({ type: 'airflow', flow01 });
  run(sim, 60);
  return sim;
}

/** Heats the STOCK bar in a hot hearth until the tip surface reaches `tipK`. */
function heatedBar(tipK: number): SimCore {
  const sim = hotHearth();
  place(sim, 'hearth');
  const t = runUntil(sim, 300, (s) => s.surfaceK[TIP]! >= tipK);
  expect(t).toBeLessThan(Infinity);
  return sim;
}

function finite(s: SimSnapshot): boolean {
  const arrays = [s.surfaceK, s.coreK, s.scale01, s.workHardening, s.crack, s.burn];
  return arrays.every((a) => a.every(Number.isFinite)) && [s.bedK, s.fire01, s.boil01].every(Number.isFinite);
}

describe('hearth', () => {
  it('ignite + airflow 0.7 reaches 1450 K within 30 s', () => {
    const sim = createSimCore();
    sim.handle({ type: 'ignite' });
    sim.handle({ type: 'airflow', flow01: 0.7 });
    const t = runUntil(sim, 60, (s) => s.bedK >= 1450);
    log('T1 bed >= 1450 K after', t, 's; settles at', (run(sim, 60), sim.snapshot().bedK));
    expect(t).toBeLessThanOrEqual(30);
  });

  it('with no air the bed stays at embers (<= 1100 K)', () => {
    const sim = createSimCore();
    sim.handle({ type: 'ignite' });
    let peak = 0;
    for (let i = 0; i < 120 / SIM.dt; i++) {
      sim.step();
      peak = Math.max(peak, sim.snapshot().bedK);
    }
    log('T1 no-air peak bed', peak);
    expect(peak).toBeLessThanOrEqual(1100);
    expect(peak).toBeGreaterThan(800);
  });

  it('is cold until ignited, and the fire grows over a few seconds', () => {
    const sim = createSimCore();
    sim.handle({ type: 'airflow', flow01: 0.7 });
    run(sim, 10);
    expect(sim.snapshot().fire01).toBe(0);
    expect(sim.snapshot().bedK).toBeCloseTo(TEMP_K.ambient, 3);
    sim.handle({ type: 'ignite' });
    run(sim, 1);
    const early = sim.snapshot().fire01;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(1);
    run(sim, 10);
    expect(sim.snapshot().fire01).toBe(1);
  });

  it('over-pumping is worse than a good rhythm; hard pumping passes the burn point', () => {
    const settled = (flow: number) => hotHearth(flow).snapshot().bedK;
    const good = settled(0.7);
    const hard = settled(1.0);
    const over = settled(1.4);
    log('bed settled: 0.7 ->', good, ' 1.0 ->', hard, ' 1.4 ->', over);
    expect(good).toBeGreaterThanOrEqual(1450);
    expect(good).toBeLessThanOrEqual(1550);
    expect(hard).toBeGreaterThan(burnPointK(STOCK.carbonPct));
    expect(over).toBeLessThan(good);
  });

  it('the bed rises faster than it falls', () => {
    const sim = hotHearth(0.7);
    const hot = sim.snapshot().bedK;
    sim.handle({ type: 'airflow', flow01: 0 });
    run(sim, 5);
    const fell = hot - sim.snapshot().bedK;
    const cold = createSimCore();
    cold.handle({ type: 'ignite' });
    run(cold, 60);
    const embers = cold.snapshot().bedK;
    cold.handle({ type: 'airflow', flow01: 0.7 });
    run(cold, 5);
    const rose = cold.snapshot().bedK - embers;
    expect(rose).toBeGreaterThan(fell);
  });
});

describe('billet heat', () => {
  it('in a hot hearth the tip reaches orange in 15-45 s; the tang stays below 750 K after 60 s', () => {
    const sim = hotHearth();
    place(sim, 'hearth');
    const t = runUntil(sim, 60, (s) => s.surfaceK[TIP]! >= TEMP_K.orange);
    run(sim, 60 - t);
    const s = sim.snapshot();
    log('T2 tip orange after', t, 's; at 60 s tip', s.surfaceK[TIP], 'core', s.coreK[TIP], 'tang', s.surfaceK[TANG]);
    expect(t).toBeGreaterThanOrEqual(15);
    expect(t).toBeLessThanOrEqual(45);
    expect(s.surfaceK[TANG]!).toBeLessThan(TEMP_K.faintRed);
    expect(s.coreK[TANG]!).toBeLessThan(TEMP_K.faintRed);
  });

  it('a hot working end lying on the anvil drops below 950 K in 30-50 s (docs/15 F4 halved the anvil contact conductance)', () => {
    const sim = heatedBar(1373);
    log('T3 start tip surface', sim.snapshot().surfaceK[TIP], 'core', sim.snapshot().coreK[TIP]);
    place(sim, 'anvil');
    const t = runUntil(sim, 60, (s) => s.surfaceK[TIP]! < 950);
    log('T3 tip < 950 K after', t, 's');
    expect(t).toBeGreaterThanOrEqual(30);
    expect(t).toBeLessThanOrEqual(50);
  });

  it('carried 2 s through the air at 1.5 m/s loses 10-80 K', () => {
    const sim = heatedBar(1380);
    const before = sim.snapshot().surfaceK[TIP]!;
    place(sim, 'air', 1.5);
    run(sim, 2);
    const loss = before - sim.snapshot().surfaceK[TIP]!;
    log('T4 from', before, 'lost', loss, 'K in 2 s');
    expect(loss).toBeGreaterThanOrEqual(10);
    expect(loss).toBeLessThanOrEqual(80);
  });

  it('a water quench from ~1200 K is below 400 K within 10 s and boils hard early', () => {
    const sim = heatedBar(1200);
    log('T5 start tip surface', sim.snapshot().surfaceK[TIP], 'core', sim.snapshot().coreK[TIP]);
    place(sim, 'water');
    run(sim, 0.5);
    const early = sim.snapshot().boil01;
    const t = runUntil(sim, 30, (s) => s.surfaceK[TIP]! < 400 && s.coreK[TIP]! < 400);
    log('T5 boil01 at 0.5 s', early, '; tip surface+core < 400 K after', t + 0.5, 's');
    expect(early).toBeGreaterThan(0.5);
    expect(t + 0.5).toBeLessThanOrEqual(10);
    place(sim, 'air');
    run(sim, 10);
    expect(sim.snapshot().boil01).toBe(0);
  });

  it('thin sections conduct and cool faster than thick ones', () => {
    const thin = stockSummary();
    for (let i = 36; i < N; i++) {
      thin.area[i] = STOCK.widthM * 0.004;
      thin.perimeter[i] = 2 * (STOCK.widthM + 0.004);
    }
    const sims = [stockSummary(), thin].map((geometry) => {
      const sim = hotHearth();
      sim.handle({ type: 'reset', geometry, carbonPct: STOCK.carbonPct });
      place(sim, 'hearth');
      run(sim, 10);
      return sim.snapshot().surfaceK[TIP]!;
    });
    expect(sims[1]!).toBeGreaterThan(sims[0]!);
  });
});

describe('damage', () => {
  it('sustained hard heating burns the bar; a normal heat does not', () => {
    const normal = hotHearth(0.7);
    place(normal, 'hearth');
    run(normal, 240);
    const n = normal.snapshot();
    log('T6 normal heat: tip', n.surfaceK[TIP], 'max burn', Math.max(...n.burn));
    expect(Math.max(...n.burn)).toBe(0);
    expect(n.burning).toBe(false);

    const hard = hotHearth(1.0);
    place(hard, 'hearth');
    const t = runUntil(hard, 240, (s) => s.burn.some((b) => b > 0));
    log('T6 hard heat burns after', t, 's');
    expect(t).toBeLessThan(Infinity);
    expect(hard.snapshot().burning).toBe(true);
    const burnt = Math.max(...hard.snapshot().burn);
    // Burn never heals.
    place(hard, 'water');
    run(hard, 20);
    expect(Math.max(...hard.snapshot().burn)).toBeGreaterThanOrEqual(burnt);
    expect(hard.snapshot().burning).toBe(false);
  });

  it('scale grows hot in the hearth and flakes off under the hammer', () => {
    const sim = heatedBar(1300);
    const scaled = sim.snapshot().scale01[TIP]!;
    const untouched = sim.snapshot().scale01[TIP - 5]!;
    expect(scaled).toBeGreaterThan(0.5);
    const strain = new Float32Array(N);
    strain[TIP] = 0.05;
    sim.handle({ type: 'strike', strain, energyJ: 60, geometry: stockSummary() });
    expect(sim.snapshot().scale01[TIP]!).toBeLessThan(scaled * 0.5);
    expect(sim.snapshot().scale01[TIP - 5]!).toBeCloseTo(untouched, 5);
  });

  it('a blow heats the struck stations by plastic work', () => {
    const sim = createSimCore();
    const before = sim.snapshot();
    const strain = new Float32Array(N);
    strain[20] = 0.1;
    sim.handle({ type: 'strike', strain, energyJ: 90, geometry: stockSummary() });
    const after = sim.snapshot();
    expect(after.surfaceK[20]!).toBeGreaterThan(before.surfaceK[20]!);
    expect(after.coreK[20]!).toBeGreaterThan(before.coreK[20]!);
    expect(after.surfaceK[10]).toBe(before.surfaceK[10]);
  });

  it('cold blows work-harden, then crack', () => {
    const sim = createSimCore();
    const strain = new Float32Array(N);
    strain[30] = 0.05;
    const geometry = stockSummary();
    sim.handle({ type: 'strike', strain, energyJ: 60, geometry });
    expect(sim.snapshot().workHardening[30]!).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) sim.handle({ type: 'strike', strain, energyJ: 60, geometry });
    const cold = sim.snapshot();
    expect(cold.workHardening[30]!).toBeGreaterThan(0.6);
    expect(cold.crack[30]!).toBeGreaterThan(0);
    expect(cold.crack[10]).toBe(0);
  });

  it('a hot blow relieves work hardening', () => {
    const geometry = stockSummary();
    const strain = new Float32Array(N);
    strain[TIP] = 0.05;
    const sim = hotHearth();
    for (let i = 0; i < 4; i++) sim.handle({ type: 'strike', strain, energyJ: 60, geometry });
    const hardened = sim.snapshot().workHardening[TIP]!;
    expect(hardened).toBeGreaterThan(0.5);
    place(sim, 'hearth');
    runUntil(sim, 60, (s) => s.surfaceK[TIP]! >= 1150);
    const before = sim.snapshot().workHardening[TIP]!;
    sim.handle({ type: 'strike', strain, energyJ: 60, geometry });
    const after = sim.snapshot().workHardening[TIP]!;
    expect(after).toBeLessThan(before * 0.5);
  });
});

describe('determinism and robustness', () => {
  function script(sim: SimCore): SimSnapshot[] {
    const out: SimSnapshot[] = [];
    const strain = new Float32Array(N);
    for (let i = 40; i < N; i++) strain[i] = 0.03;
    const cmds: [number, SimCommand][] = [
      [0, { type: 'ignite' }],
      [5, { type: 'airflow', flow01: 0.8 }],
      [200, { type: 'placement', placement: { medium: 'hearth', from01: 0.35, to01: 1, airSpeed: 0 } }],
      [900, { type: 'placement', placement: { medium: 'anvil', from01: 0.2, to01: 1, airSpeed: 0 } }],
      [920, { type: 'strike', strain, energyJ: 70, geometry: stockSummary() }],
      [1000, { type: 'placement', placement: { medium: 'water', from01: 0.3, to01: 1, airSpeed: 0 } }],
    ];
    for (let tick = 0; tick < 1200; tick++) {
      for (const [at, cmd] of cmds) if (at === tick) sim.handle(cmd);
      sim.step();
      if (tick % 50 === 0) out.push(sim.snapshot());
    }
    return out;
  }

  it('the same command sequence gives identical output', () => {
    expect(script(createSimCore())).toEqual(script(createSimCore()));
  });

  it('snapshots own fresh copies', () => {
    const sim = createSimCore();
    const a = sim.snapshot();
    a.surfaceK[0] = 9999;
    const b = sim.snapshot();
    expect(b.surfaceK[0]).toBe(TEMP_K.ambient);
    expect(b.surfaceK).not.toBe(a.surfaceK);
    expect(b.surfaceK.length).toBe(N);
  });

  it('reset gives a fresh ambient bar and leaves the hearth alone', () => {
    const sim = heatedBar(1300);
    const bed = sim.snapshot().bedK;
    sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct: STOCK.carbonPct });
    const s = sim.snapshot();
    expect(s.surfaceK.every((t) => t === TEMP_K.ambient)).toBe(true);
    expect(s.burn.every((b) => b === 0)).toBe(true);
    expect(s.bedK).toBe(bed);
    expect(s.fire01).toBe(1);
  });

  it('no NaN with a 2 mm tip through hearth, anvil and quench', () => {
    const geometry = stockSummary();
    for (let i = 0; i < 12; i++) {
      const t = 0.002 + (i / 12) * 0.01;
      const w = 0.03;
      geometry.area[N - 1 - i] = w * t;
      geometry.perimeter[N - 1 - i] = 2 * (w + t);
      geometry.ds[N - 1 - i] = (STOCK.lengthM / N) * ((STOCK.widthM * STOCK.thicknessM) / (w * t));
    }
    const sim = hotHearth(1.2);
    sim.handle({ type: 'reset', geometry, carbonPct: STOCK.carbonPct });
    const strain = new Float32Array(N).fill(0.02);
    const all: SimSnapshot[] = [];
    for (const medium of ['hearth', 'anvil', 'water', 'air'] as const) {
      place(sim, medium, 3);
      for (let i = 0; i < 400; i++) {
        sim.step();
        if (i % 50 === 0) sim.handle({ type: 'strike', strain, energyJ: 90, geometry });
        all.push(sim.snapshot());
      }
    }
    expect(all.every(finite)).toBe(true);
    for (const s of all) for (const t of s.surfaceK) expect(t).toBeLessThan(2000);
    log('2 mm tip final', all.at(-1)!.surfaceK[TIP]);
  });

  it('degenerate commands do not break the state', () => {
    const sim = createSimCore();
    sim.handle({ type: 'airflow', flow01: Number.NaN });
    sim.handle({ type: 'placement', placement: { medium: 'water', from01: Number.NaN, to01: 2, airSpeed: -1 } });
    const bad = { ds: new Float32Array(N), area: new Float32Array(N), perimeter: new Float32Array(N).fill(Number.NaN) };
    sim.handle({ type: 'strike', strain: new Float32Array(N).fill(Number.NaN), energyJ: Number.POSITIVE_INFINITY, geometry: bad });
    sim.handle({ type: 'strike', strain: new Float32Array(3), energyJ: 10, geometry: { ds: new Float32Array(3), area: new Float32Array(3), perimeter: new Float32Array(3) } });
    sim.handle({ type: 'ignite' });
    run(sim, 5);
    expect(finite(sim.snapshot())).toBe(true);
  });
});
