/**
 * Replay fix Q1 (docs/16): the quench says why it came out hard or soft. The pure rule (`game/quench.ts`), and the
 * knife replay from the round-2 playtest: the same blade quenched late reads "cooled below critical heat", and
 * quenched promptly reads "Hard".
 */
import { describe, expect, it } from 'vitest';
import type { BilletGeometrySummary } from '../src/contracts/billet';
import { BILLET, STEELS } from '../src/contracts/constants';
import { restingBellows, stepBellows } from '../src/game/bellows';
import { TANG_GRIP } from '../src/game/grip';
import {
  COOLED_REMARK, LEAVE_IN_REMARK, quenchEntry, quenchHeatTail, quenchNow, quenchVerdict, SETTLE_K, stationSpan,
  type QuenchEntry, type QuenchNow, type QuenchVerdictKind,
} from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { criticalK } from '../src/sim/phases';
import { SimEngine } from '../src/sim/simCore';

const N = BILLET.stations;
const DT = 0.05;
const HIGH = criticalK(STEELS.highCarbon.carbonPct);
const STEEL = { ac1K: HIGH.ac1, msK: HIGH.ms };

const entry = (patch: Partial<QuenchEntry> = {}): QuenchEntry => ({ hardening: true, late: new Uint8Array(N), thickEnd: true, ...patch });
const now = (hottestK: number, hardestHRC = 62.4, late: Partial<QuenchNow> = {}): QuenchNow =>
  ({ hottestK, hardestHRC, lateSoftM: 0, ...late });

describe('the quench verdict rule', () => {
  it('a blade that went in late is told why as soon as 2 cm of it has turned soft', () => {
    // The thin blade turned to pearlite while the thick end is still hot.
    const soft = now(900, 51, { lateSoftM: 0.12 });
    expect(quenchVerdict(entry(), soft, STEEL)).toEqual({ kind: 'cooled', text: COOLED_REMARK });
    expect(COOLED_REMARK).toMatch(/^Part of the blade had cooled below critical heat before it went in/);
    // Not for a station at the edge of the fire.
    expect(quenchVerdict(entry(), { ...soft, lateSoftM: 0.012 }, STEEL)!.kind).toBe('leaveIn');
  });

  it('says to leave it in until the hottest station under the quench passes the hardening point', () => {
    expect(quenchVerdict(entry(), now(1000), STEEL)).toEqual({ kind: 'leaveIn', text: LEAVE_IN_REMARK });
    expect(quenchVerdict(entry(), now(HIGH.ms + 1), STEEL)!.kind).toBe('leaveIn');
    expect(LEAVE_IN_REMARK).toBe('The thick end is still above the hardening point — leave it in.');
    expect(quenchVerdict(entry({ thickEnd: false }), now(700), STEEL)!.text).toMatch(/^It is still above the hardening point/);
  });

  it('gives the hardness once the hottest is well below Ms, while martensite settles', () => {
    expect(quenchVerdict(entry(), now(HIGH.ms - 1), STEEL)).toBeNull();
    expect(quenchVerdict(entry(), now(HIGH.ms - SETTLE_K - 1, 62.4), STEEL)).toEqual({ kind: 'hard', text: 'Hard: about 62 HRC at the edge.' });
    expect(quenchVerdict(entry(), now(340, 44.2), STEEL)!.text).toBe('Only partly hardened: about 44 HRC at its hardest.');
    expect(quenchVerdict(entry(), now(340, 12), STEEL)!.text).toBe('It stayed soft.');
  });

  it('says nothing about a quench that was never going to harden (a cold dip after tempering)', () => {
    expect(quenchVerdict(entry({ hardening: false }), now(400), STEEL)).toBeNull();
    expect(quenchVerdict(entry({ hardening: false }), now(340, 58), STEEL)).toBeNull();
  });

  it('the tub and oil prompts carry the hottest heat, in °C', () => {
    expect(quenchHeatTail(913.15)).toBe('hottest 640 °C');
  });
});

describe('reading the stations under the quench', () => {
  it('finds the span by the lengths of the stations, not their count', () => {
    // A drawn-out end: the last 8 stations are three times as long as the rest, so they are 0.24 of 0.64 m.
    const ds = Array.from({ length: N }, (_, i) => (i >= N - 8 ? 0.03 : 0.01));
    const span = stationSpan(ds, 0.63, 1);
    expect(span.last).toBe(N - 1);
    expect(span.first).toBe(N - 8);
    expect(stationSpan(ds, 0, 1)).toEqual({ first: 0, last: N - 1 });
  });

  it('marks the stations that held austenite but sat below Ac1 long enough for pearlite to start', () => {
    const s = {
      // In the fire's heat; below Ac1 a while (twice); below Ac1 a moment; never austenitized; intercritical mild.
      surfaceK: [1100, 934, 934, 990, 600, 1030],
      austenite: [1, 0.92, 0.92, 1, 0, 0.6],
      peakAustenite: [1, 1, 1, 1, 0, 1],
      incubation: [0, 2.1, 2.1, 0.1, 0, 0],
    };
    const area = [6e-4, 2e-4, 2e-4, 2e-4, 6e-4, 6e-4];
    const e = quenchEntry(s, area, { first: 0, last: 5 }, STEEL);
    expect(e.hardening).toBe(true);
    expect([...e.late]).toEqual([0, 1, 1, 0, 0, 0]);
    expect(e.thickEnd).toBe(true);
    // A cold dip after tempering: the cycle that hardened it has ended, so its peak austenite is forgotten.
    const dip = { ...s, austenite: new Array(6).fill(0), peakAustenite: new Array(6).fill(0), surfaceK: new Array(6).fill(500) };
    expect(quenchEntry(dip, area, { first: 0, last: 5 }, STEEL).hardening).toBe(false);
  });

  it('reads the hottest and the hardest station now, and how much of the late part came out soft', () => {
    const late = entry({ late: Uint8Array.from([0, 1, 1, 0]) });
    const s = {
      surfaceK: [800, 420, 400, 900], hardnessHRC: [20, 33, 63, 30], austenite: [1, 0.1, 0.1, 1], martensite: [0, 0.1, 0.8, 0],
    };
    expect(quenchNow(s, [0.01, 0.01, 0.01, 0.01], { first: 0, last: 3 }, late)).toEqual({ hottestK: 900, hardestHRC: 63, lateSoftM: 0.01 });
  });
});

/** The knife as the round-2 player left it: stock tang, a 55 × 3.6 mm blade, and a thick unforged end. */
function knifeSummary(): BilletGeometrySummary {
  const L = 0.382;
  const ds = new Float32Array(N).fill(L / N), area = new Float32Array(N), perimeter = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let w = 0.055, t = 0.0036;
    if (i <= 12) w = t = 0.024;
    else if (i >= 39) t = 0.0036 + ((i - 38) / 9) * (0.011 - 0.0036);
    area[i] = w * t;
    perimeter[i] = 2 * (w + t);
  }
  return { ds, area, perimeter };
}

/**
 * Heat the knife in the hearth at a steady 0.9 strokes/s until its thick end is at 1390 K, hold it in the air until
 * that end falls to `entryTipK`, then quench it in the oil for 90 s, reading the verdict every tick as the core does.
 */
function knifeQuench(entryTipK: number) {
  const g = knifeSummary();
  const L = g.ds.reduce((a, b) => a + b, 0);
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: g, carbonPct: STEELS.highCarbon.carbonPct });
  sim.handle({ type: 'ignite' });
  let bellows = restingBellows, t = 0, next = 0, pressing = false;
  const tick = (pump: boolean) => {
    if (pump && !pressing && t >= next) {
      pressing = true;
      next = t + 1 / 0.9;
    }
    if (pressing && bellows.position01 >= 1) pressing = false;
    bellows = stepBellows(bellows, pressing, DT);
    sim.handle({ type: 'airflow', flow01: bellows.flow01 });
    sim.step();
    t += DT;
  };
  for (let i = 0; i < 60 / DT; i++) tick(true);
  sim.handle({ type: 'placement', placement: placementFor('hearth', 0, TANG_GRIP, L, 0) });
  while (sim.bar.surfaceK[N - 1]! < 1390) tick(true);
  sim.handle({ type: 'placement', placement: placementFor('held', 0, TANG_GRIP, L) });
  while (sim.bar.surfaceK[N - 1]! > entryTipK) tick(false);

  const oil = placementFor('oil', 0, TANG_GRIP, L);
  const span = stationSpan(g.ds, oil.from01, oil.to01);
  const atEntry = sim.snapshot();
  const e = quenchEntry({ surfaceK: atEntry.surfaceK, ...atEntry.phases }, g.area, span, STEEL);
  sim.handle({ type: 'placement', placement: oil });
  const said = new Map<QuenchVerdictKind, { atS: number; text: string }>();
  for (let s = DT; s <= 90; s += DT) {
    tick(false);
    const snap = sim.snapshot();
    const v = quenchVerdict(e, quenchNow({ ...snap.phases, surfaceK: snap.surfaceK, hardnessHRC: snap.hardnessHRC }, g.ds, span, e), STEEL);
    if (v && !said.has(v.kind)) said.set(v.kind, { atS: s, text: v.text });
  }
  const blade = Array.from(sim.snapshot().hardnessHRC).slice(14, 38);
  return { said, bladeHRC: Math.min(...blade), hardestHRC: Math.max(...sim.snapshot().hardnessHRC.subarray(span.first, span.last + 1)) };
}

describe('the knife replay (round 2, docs/16 Q1)', () => {
  it('quenched late, after waiting for the thick end, the blade is soft and the quench says why', () => {
    const late = knifeQuench(1060);
    expect(late.bladeHRC).toBeLessThan(40);
    // Told to leave it in at first, then why it stayed soft as soon as the thin blade has settled, never "Hard".
    expect([...late.said.keys()]).toEqual(['leaveIn', 'cooled']);
    expect(late.said.get('cooled')!.atS).toBeLessThan(5);
  });

  it('quenched promptly, the blade hardens and the quench says how hard, close to the final number', () => {
    const prompt = knifeQuench(1300);
    expect(prompt.bladeHRC).toBeGreaterThanOrEqual(60);
    expect(prompt.said.has('cooled')).toBe(false);
    expect(prompt.said.has('leaveIn')).toBe(true);
    const hard = prompt.said.get('hard')!;
    expect(hard.text).toMatch(/^Hard: about \d+ HRC at the edge\.$/);
    expect(Math.abs(Number(hard.text.match(/\d+/)![0]) - prompt.hardestHRC)).toBeLessThanOrEqual(1);

  });
});
