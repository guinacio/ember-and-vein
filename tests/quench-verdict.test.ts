/**
 * Replay fix Q1 (docs/16): the quench says why it came out hard or soft. The pure rule (`game/quench.ts`), and the
 * real heat solver: the round-2 knife quenched late reads "cooled below critical heat" and quenched promptly reads
 * "Hard"; the number it gives is the settled one (review C6); a re-dip or a dip after the plate says nothing (C5);
 * and a worked piece is finished with the last word, never before it (C8).
 */
import { describe, expect, it } from 'vitest';
import type { BilletGeometrySummary } from '../src/contracts/billet';
import { BILLET, STEELS } from '../src/contracts/constants';
import type { PieceStatus } from '../src/contracts/workpiece';
import { restingBellows, stepBellows } from '../src/game/bellows';
import { TANG_GRIP } from '../src/game/grip';
import {
  COOLED_REMARK, FINISH_BELOW_K, LEAVE_IN_REMARK, newQuenchWatch, QUENCH_FINISHED_REMARK, quenchEntry, quenchHeatTail,
  quenchNow, quenchVerdict, SETTLE_K, SETTLED_HRC_PER_S, stationSpan, STILL_HARDENING_REMARK, stepQuench,
  type QuenchEntry, type QuenchNow, type QuenchVerdictKind,
} from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { stockSummary } from '../src/sim/geometry';
import { criticalK } from '../src/sim/phases';
import { SimEngine } from '../src/sim/simCore';
import { bladeSummary } from './helpers/heatTreat';

const N = BILLET.stations;
const DT = 0.05;
const HIGH = criticalK(STEELS.highCarbon.carbonPct);
const STEEL = { ac1K: HIGH.ac1, msK: HIGH.ms };
const SETTLED = 0;

const entry = (patch: Partial<QuenchEntry> = {}): QuenchEntry => ({ hardening: true, late: new Uint8Array(N), thickEnd: true, ...patch });
const now = (hottestK: number, hardestHRC = 62.4, late: Partial<QuenchNow> = {}): QuenchNow =>
  ({ hottestK, hardestHRC, lateSoftM: 0, ...late });

describe('the quench verdict rule', () => {
  it('a blade that went in late is told why as soon as 2 cm of it has turned soft', () => {
    // The thin blade turned to pearlite while the thick end is still hot.
    const soft = now(900, 51, { lateSoftM: 0.12 });
    expect(quenchVerdict(entry(), soft, STEEL, Infinity)).toEqual({ kind: 'cooled', text: COOLED_REMARK });
    expect(COOLED_REMARK).toMatch(/^Part of the blade had cooled below critical heat before it went in/);
    // Not for a station at the edge of the fire.
    expect(quenchVerdict(entry(), { ...soft, lateSoftM: 0.012 }, STEEL, Infinity)!.kind).toBe('leaveIn');
    // Said once; the watch then goes on to the hardness, which can be no better than partly hardened.
    expect(quenchVerdict(entry(), soft, STEEL, Infinity, new Set(['cooled']))!.kind).toBe('leaveIn');
    expect(quenchVerdict(entry(), now(340, 62, { lateSoftM: 0.12 }), STEEL, SETTLED, new Set(['cooled'])))
      .toEqual({ kind: 'hard', text: 'Only partly hardened: about 62 HRC at its hardest.' });
  });

  it('says to leave it in until the hottest station under the quench passes the hardening point', () => {
    expect(quenchVerdict(entry(), now(1000), STEEL, Infinity)).toEqual({ kind: 'leaveIn', text: LEAVE_IN_REMARK });
    expect(quenchVerdict(entry(), now(HIGH.ms + 1), STEEL, SETTLED)!.text).toBe(LEAVE_IN_REMARK);
    expect(LEAVE_IN_REMARK).toBe('The thick end is still above the hardening point — leave it in.');
    expect(quenchVerdict(entry({ thickEnd: false }), now(700), STEEL, Infinity)!.text).toMatch(/^It is still above the hardening point/);
  });

  it('then that it is still hardening, until the hottest is well below Ms and the number has stopped rising (C6)', () => {
    const still = { kind: 'leaveIn', text: STILL_HARDENING_REMARK };
    expect(STILL_HARDENING_REMARK).toBe('It is still hardening — leave it in.');
    expect(quenchVerdict(entry(), now(HIGH.ms - 1), STEEL, SETTLED)).toEqual(still);
    expect(quenchVerdict(entry(), now(HIGH.ms - SETTLE_K + 1), STEEL, SETTLED)).toEqual(still);
    // Cold enough, but martensite is still forming: an even blade reads 6-7 HRC short here.
    const cold = now(HIGH.ms - SETTLE_K - 1, 62.4);
    expect(quenchVerdict(entry(), cold, STEEL, SETTLED_HRC_PER_S)).toEqual(still);
    expect(quenchVerdict(entry(), cold, STEEL, Infinity)).toEqual(still);
    expect(quenchVerdict(entry(), cold, STEEL, SETTLED_HRC_PER_S * 0.9)).toEqual({ kind: 'hard', text: 'Hard: about 62 HRC at the edge.' });
    expect(quenchVerdict(entry(), now(340, 44.2), STEEL, SETTLED)!.text).toBe('Only partly hardened: about 44 HRC at its hardest.');
    expect(quenchVerdict(entry(), now(340, 12), STEEL, SETTLED)!.text).toBe('It stayed soft.');
    // Steel staying soft is not "still hardening": it waits quietly for its verdict.
    expect(quenchVerdict(entry(), now(HIGH.ms - 10, 12), STEEL, SETTLED)).toBeNull();
    // Said once.
    expect(quenchVerdict(entry(), cold, STEEL, SETTLED, new Set(['hard']))).toBeNull();
  });

  it('says nothing about a quench that was never going to harden', () => {
    expect(quenchVerdict(entry({ hardening: false }), now(400), STEEL, SETTLED)).toBeNull();
    expect(quenchVerdict(entry({ hardening: false }), now(340, 58), STEEL, SETTLED)).toBeNull();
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

  it('marks the stations that still hold austenite but sat below Ac1 long enough for pearlite to start', () => {
    const s = {
      // In the fire's heat; below Ac1 a while (twice); below Ac1 a moment; never austenitized; intercritical mild;
      // already quenched (retained austenite only, its count long past the nose).
      surfaceK: [1100, 934, 934, 990, 600, 1030, 400],
      austenite: [1, 0.92, 0.92, 1, 0, 0.6, 0.15],
      incubation: [0, 2.1, 2.1, 0.1, 0, 0, 3.5],
    };
    const area = [6e-4, 2e-4, 2e-4, 2e-4, 6e-4, 6e-4, 6e-4];
    const e = quenchEntry(s, area, { first: 0, last: 6 }, STEEL);
    expect(e.hardening).toBe(true);
    expect([...e.late]).toEqual([0, 1, 1, 0, 0, 0, 0]);
    expect(e.thickEnd).toBe(true);
  });

  it('a hardened piece dipped again is not a hardening quench, whatever its count toward pearlite (C5)', () => {
    // As the sim leaves 0.8 % C after a quench: 15 % retained austenite and a Scheil sum past the nose.
    const quenched = { surfaceK: new Array(6).fill(400), austenite: new Array(6).fill(0.15), incubation: new Array(6).fill(3) };
    const e = quenchEntry(quenched, new Array(6).fill(2e-4), { first: 0, last: 5 }, STEEL);
    expect(e.hardening).toBe(false);
    expect([...e.late]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('reads the hottest and the hardest station now, and how much of the late part came out soft', () => {
    const late = entry({ late: Uint8Array.from([0, 1, 1, 0]) });
    const s = {
      surfaceK: [800, 420, 400, 900], hardnessHRC: [20, 33, 63, 30], austenite: [1, 0.1, 0.1, 1], martensite: [0, 0.1, 0.8, 0],
    };
    expect(quenchNow(s, [0.01, 0.01, 0.01, 0.01], { first: 0, last: 3 }, late)).toEqual({ hottestK: 900, hardestHRC: 63, lateSoftM: 0.01 });
  });
});

const forging = (patch: Partial<PieceStatus> = {}): PieceStatus => ({ worked: true, finished: false, decorativeGrip: false, ...patch });
const texts = (effects: ReturnType<typeof stepQuench>['effects']) => effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));
const finishes = (effects: ReturnType<typeof stepQuench>['effects']) =>
  effects.some((e) => e.type === 'status' && e.patch.finished === true && e.patch.decorativeGrip === false);

describe('the quench watch (review C6, C8)', () => {
  it('gives the hardness once it has risen less than the threshold over a second of sim time', () => {
    let watch = newQuenchWatch(entry({ thickEnd: false }));
    const at = (tick: number, hrc: number) => {
      const out = stepQuench(watch, now(340, hrc), { tick, maxSurfaceK: 340, status: forging({ worked: false }) }, STEEL);
      watch = out.watch;
      return texts(out.effects);
    };
    // Rising 1 HRC a second, read every other tick: still hardening.
    for (let tick = 0; tick <= 40; tick += 2) expect(at(tick, 60 + tick * 0.05)).toEqual([STILL_HARDENING_REMARK]);
    // The same tick read twice changes nothing.
    expect(at(40, 70)).toEqual([STILL_HARDENING_REMARK]);
    expect(watch.recent.at(-1)).toEqual({ tick: 40, hrc: 62 });
    // Flat from tick 41: settled once the reading a second back is the flat one.
    for (let tick = 41; tick < 60; tick++) expect(at(tick, 62)).toEqual([STILL_HARDENING_REMARK]);
    expect(at(60, 62)).toEqual(['Hard: about 62 HRC at the edge.']);
    expect(at(61, 62)).toEqual([]);
  });

  it('starts the trend over if the sim goes back (a loaded save)', () => {
    let watch = newQuenchWatch(entry());
    for (let tick = 100; tick <= 140; tick++) watch = stepQuench(watch, now(340), { tick, maxSurfaceK: 340, status: forging() }, STEEL).watch;
    expect(watch.said.has('hard')).toBe(true);
    let fresh = newQuenchWatch(entry());
    fresh = stepQuench(fresh, now(340), { tick: 140, maxSurfaceK: 340, status: forging() }, STEEL).watch;
    const back = stepQuench(fresh, now(340), { tick: 10, maxSurfaceK: 340, status: forging() }, STEEL);
    expect(back.watch.recent).toEqual([{ tick: 10, hrc: 62.4 }]);
    expect(texts(back.effects)).toEqual([STILL_HARDENING_REMARK]);
  });

  it('finishes a worked piece with the hardness, in one remark, never before it (C8)', () => {
    let watch = newQuenchWatch(entry());
    // Cold all over, but the number is still rising: no finish.
    for (let tick = 0; tick <= 20; tick++) {
      const out = stepQuench(watch, now(340, 50 + tick * 0.1), { tick, maxSurfaceK: 340, status: forging() }, STEEL);
      expect(finishes(out.effects)).toBe(false);
      watch = out.watch;
    }
    let out = stepQuench(watch, now(340, 62.4), { tick: 21, maxSurfaceK: 340, status: forging() }, STEEL);
    for (let tick = 22; !out.watch.said.has('hard'); tick++) {
      out = stepQuench(out.watch, now(340, 62.4), { tick, maxSurfaceK: 340, status: forging() }, STEEL);
    }
    expect(out.effects).toEqual([
      { type: 'status', patch: { finished: true, decorativeGrip: false } },
      { type: 'remark', text: 'Hard: about 62 HRC at the edge. Finished — H adds a grip at the anvil.' },
    ]);
  });

  it('a verdict said while the bar above the bath is still hot finishes it later, once it is cold', () => {
    let watch = newQuenchWatch(entry());
    const at = (tick: number, wholeK: number, status = forging()) => {
      const out = stepQuench(watch, now(340), { tick, maxSurfaceK: wholeK, status }, STEEL);
      watch = out.watch;
      return out.effects;
    };
    let effects = at(0, 600);
    for (let tick = 1; !watch.said.has('hard'); tick++) effects = at(tick, 600);
    expect(effects).toEqual([{ type: 'remark', text: 'Hard: about 62 HRC at the edge.' }]);
    expect(at(100, FINISH_BELOW_K + 1)).toEqual([]);
    expect(at(101, FINISH_BELOW_K - 1)).toEqual([
      { type: 'status', patch: { finished: true, decorativeGrip: false } }, { type: 'remark', text: QUENCH_FINISHED_REMARK },
    ]);
    // An unworked or already finished piece is not finished by the quench.
    expect(finishes(at(102, 300, forging({ worked: false })))).toBe(false);
    expect(finishes(at(103, 300, forging({ finished: true })))).toBe(false);
  });

  it('a quench that was never going to harden finishes a worked piece below about 220 °C, as before', () => {
    const watch = newQuenchWatch(entry({ hardening: false }));
    const step = (wholeK: number) => stepQuench(watch, now(wholeK, 10), { tick: 1, maxSurfaceK: wholeK, status: forging() }, STEEL).effects;
    expect(step(FINISH_BELOW_K + 1)).toEqual([]);
    expect(step(FINISH_BELOW_K - 1)).toEqual([
      { type: 'status', patch: { finished: true, decorativeGrip: false } }, { type: 'remark', text: QUENCH_FINISHED_REMARK },
    ]);
    expect(QUENCH_FINISHED_REMARK).toBe('Finished. Press I to inspect the piece in hand. H adds a grip at the anvil.');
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

/** A lit forge with a piece in the real heat solver, pumped at a steady 0.9 strokes/s while `pump` is asked for. */
class Forge {
  readonly sim = new SimEngine();
  readonly lengthM: number;
  readonly steel: { ac1K: number; msK: number };
  status = forging();
  private bellows = restingBellows;
  private t = 0;
  private next = 0;
  private pressing = false;

  constructor(readonly g: BilletGeometrySummary, steel: keyof typeof STEELS = 'highCarbon') {
    this.lengthM = g.ds.reduce((a, b) => a + b, 0);
    const { ac1, ms } = criticalK(STEELS[steel].carbonPct);
    this.steel = { ac1K: ac1, msK: ms };
    this.sim.handle({ type: 'reset', geometry: g, carbonPct: STEELS[steel].carbonPct });
    this.sim.handle({ type: 'ignite' });
    for (let i = 0; i < 60 / DT; i++) this.tick(true);
  }

  tick(pump: boolean): void {
    if (pump && !this.pressing && this.t >= this.next) {
      this.pressing = true;
      this.next = this.t + 1 / 0.9;
    }
    if (this.pressing && this.bellows.position01 >= 1) this.pressing = false;
    this.bellows = stepBellows(this.bellows, this.pressing, DT);
    this.sim.handle({ type: 'airflow', flow01: this.bellows.flow01 });
    this.sim.step();
    this.t += DT;
  }

  to(location: 'hearth' | 'held' | 'plate'): this {
    this.sim.handle({ type: 'placement', placement: placementFor(location, 0, TANG_GRIP, this.lengthM, 0) });
    return this;
  }

  for(seconds: number, pump = false): this {
    for (let i = 0; i < seconds / DT; i++) this.tick(pump);
    return this;
  }

  /**
   * Quench for `seconds`, reading and stepping the watch every tick as roam does. What it said and when, when the
   * piece was finished, and when the whole bar first fell below the old finish line.
   */
  quench(medium: 'oil' | 'tub', seconds = 120) {
    const placement = placementFor(medium, 0, TANG_GRIP, this.lengthM);
    const span = stationSpan(this.g.ds, placement.from01, placement.to01);
    const atEntry = this.sim.snapshot();
    let watch = newQuenchWatch(quenchEntry({ surfaceK: atEntry.surfaceK, ...atEntry.phases }, this.g.area, span, this.steel));
    this.sim.handle({ type: 'placement', placement });
    const said: { atS: number; text: string; kind?: QuenchVerdictKind }[] = [];
    let finishedAtS: number | null = null, wholeColdAtS: number | null = null;
    for (let i = 1; i <= seconds / DT; i++) {
      this.tick(false);
      const snap = this.sim.snapshot();
      const reading = quenchNow({ ...snap.phases, surfaceK: snap.surfaceK, hardnessHRC: snap.hardnessHRC }, this.g.ds, span, watch.entry);
      const maxSurfaceK = Math.max(...snap.surfaceK);
      const was = watch.said;
      const out = stepQuench(watch, reading, { tick: snap.tick, maxSurfaceK, status: this.status }, this.steel);
      watch = out.watch;
      const kind = [...watch.said].find((k) => !was.has(k));
      for (const text of texts(out.effects)) if (!said.some((s) => s.text === text)) said.push({ atS: i * DT, text, kind });
      for (const e of out.effects) {
        if (e.type !== 'status') continue;
        this.status = { ...this.status, ...e.patch };
        finishedAtS = i * DT;
      }
      if (wholeColdAtS === null && maxSurfaceK < FINISH_BELOW_K) wholeColdAtS = i * DT;
    }
    const snap = this.sim.snapshot();
    const hardestHRC = Math.max(...snap.hardnessHRC.subarray(span.first, span.last + 1));
    const verdict = said.find((s) => s.kind === 'hard');
    return {
      said, verdict, finishedAtS, wholeColdAtS, hardestHRC, entry: watch.entry,
      saidHRC: verdict ? Number(verdict.text.match(/(\d+) HRC/)?.[1]) : NaN,
    };
  }
}

/**
 * Heat the knife in the hearth at a steady 0.9 strokes/s until its thick end is at 1390 K, then hold it in the air
 * until that end falls to `entryTipK`.
 */
function knife(entryTipK: number): Forge {
  const f = new Forge(knifeSummary()).to('hearth');
  while (f.sim.bar.surfaceK[N - 1]! < 1390) f.tick(true);
  f.to('held');
  while (f.sim.bar.surfaceK[N - 1]! > entryTipK) f.tick(false);
  return f;
}

/** A piece heated `heatS` in the hearth at a steady rhythm, then carried 2 s to the quench. */
const heated = (g: BilletGeometrySummary, heatS: number, steel: keyof typeof STEELS = 'highCarbon') =>
  new Forge(g, steel).to('hearth').for(heatS, true).to('held').for(2);

describe('the knife replay (round 2, docs/16 Q1)', () => {
  it('quenched late, after waiting for the thick end, the blade is soft and the quench says why', () => {
    const f = knife(1060);
    const late = f.quench('oil', 90);
    expect(Math.min(...Array.from(f.sim.snapshot().hardnessHRC).slice(14, 38))).toBeLessThan(40);
    // Told to leave it in at first, then why it stayed soft as soon as the thin blade has settled.
    const cooled = late.said.find((s) => s.text === COOLED_REMARK)!;
    expect(late.said[0]!.text).toMatch(/still above the hardening point/);
    expect(cooled.atS).toBeLessThan(5);
    // Never "Hard": however hard the thick end, the last word is that it only partly hardened, and the finish with it.
    expect(late.verdict!.text).toMatch(/^Only partly hardened: about \d+ HRC at its hardest\. Finished — H adds a grip/);
    expect(late.finishedAtS).toBe(late.verdict!.atS);
  });

  it.each(['oil', 'tub'] as const)('quenched promptly in the %s, it says how hard, settled, and finishes with it', (medium) => {
    const prompt = knife(1300).quench(medium, 120);
    expect(prompt.said.some((s) => s.text === COOLED_REMARK)).toBe(false);
    expect(prompt.said[0]!.text).toMatch(/still above the hardening point/);
    expect(prompt.verdict!.text).toMatch(/^Hard: about \d+ HRC at the edge\. Finished — H adds a grip at the anvil\.$/);
    expect(Math.abs(prompt.saidHRC - prompt.hardestHRC)).toBeLessThanOrEqual(1);
    // C8: the finish comes with the verdict, though the whole bar was below the old finish line before it.
    expect(prompt.finishedAtS).toBe(prompt.verdict!.atS);
    expect(prompt.wholeColdAtS).toBeLessThanOrEqual(prompt.verdict!.atS);
  });
});

// Measured with the threshold at 0.05 HRC/s (and at 0.1 for comparison, the said number before rounding):
//   30 × 4 oil   62.2 at 52.7 s, final 62.9 (0.1: 61.7 at 45 s)      30 × 3.6 oil  62.6 at 50 s, final 63.2
//   30 × 6 oil   60.0 at 67.3 s, final 60.9 (0.1: 59.4 at 58 s)      30 × 4 tub    65.0 at 18 s, final 65.5
//   knife oil    62.0 at 55 s,   final 62.8                          knife tub     65.0 at 19 s, final 65.5
//   24 mm stock oil 48.6 at 115 s, final 49.4: "Only partly hardened", as the final number reads.
describe('the settled number (review C6)', () => {
  it.each([
    ['a 30 × 4 mm blade in oil', bladeSummary(), 'oil'],
    ['a 30 × 4 mm blade in the tub', bladeSummary(), 'tub'],
    ['a 6 mm blade in oil', bladeSummary(0.03, 0.006), 'oil'],
  ] as const)('%s hears its final hardness to within 1 HRC', (_, g, medium) => {
    const q = heated(g, 40).quench(medium, 200);
    expect(q.entry.thickEnd).toBe(false);
    expect(q.verdict!.text).toMatch(/^Hard: about \d+ HRC/);
    expect(Math.abs(q.saidHRC - q.hardestHRC)).toBeLessThanOrEqual(1);
    expect(q.finishedAtS).toBe(q.verdict!.atS);
  });

  it('24 mm stock in oil reads on the same side of 50 HRC as it ends', () => {
    const q = heated(stockSummary(), 150).quench('oil', 200);
    expect(q.verdict!.text.startsWith('Hard')).toBe(q.hardestHRC >= 50);
    expect(Math.abs(q.saidHRC - q.hardestHRC)).toBeLessThanOrEqual(1);
  });
});

describe('a later dip of a hardened piece (review C5)', () => {
  it('back in the oil 3 s after a prompt quench: nothing said, and no talk of a late quench', () => {
    const f = knife(1300);
    expect(f.quench('oil', 90).verdict!.text).toMatch(/^Hard/);
    const again = f.to('held').for(3).quench('oil', 60);
    expect(again.entry.hardening).toBe(false);
    expect(again.said).toEqual([]);
  });

  it('a dip in the tub after tempering on the plate: nothing said', () => {
    const f = heated(bladeSummary(), 40);
    expect(f.quench('oil', 90).verdict!.text).toMatch(/^Hard/);
    f.to('plate').for(90, true);
    expect(f.sim.snapshot().hardnessHRC[N - 1]).toBeLessThan(62);
    const dip = f.quench('tub', 30);
    expect(dip.entry.hardening).toBe(false);
    expect(dip.said).toEqual([]);
  });
});

describe('mild steel in the tub (e2e/loop)', () => {
  it('says how hard while the bar is still hot, then finishes it once cold, as before', () => {
    const q = heated(stockSummary(), 150, 'mild').quench('tub', 90);
    expect(q.verdict!.atS).toBeLessThan(q.wholeColdAtS!);
    expect(q.verdict!.text).not.toMatch(/Finished/);
    expect(q.finishedAtS).toBe(q.wholeColdAtS);
    expect(q.said.at(-1)!.text).toBe(QUENCH_FINISHED_REMARK);
  });
});
