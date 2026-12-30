/**
 * Replay fix Q1 (docs/16): the quench says why it came out hard or soft. The pure rule (`game/quench.ts`), and the
 * real heat solver: the round-2 knife quenched late reads "cooled below critical heat" and quenched promptly reads
 * "Hard"; the number it gives is the settled one (review C6), said once less than 1 HRC is still to come (round 3);
 * a re-dip or a dip after the plate says nothing (C5); a worked piece is finished with the last word, never before
 * it (C8); and a piece lifted out before that word is told what that means and watched on in hand (round 3).
 */
import { describe, expect, it } from 'vitest';
import type { BilletGeometrySummary } from '../src/contracts/billet';
import { BILLET, STEELS } from '../src/contracts/constants';
import type { PieceStatus } from '../src/contracts/workpiece';
import { restingBellows, stepBellows } from '../src/game/bellows';
import { TANG_GRIP } from '../src/game/grip';
import {
  COOLED_REMARK, FINISH_BELOW_K, LEAVE_IN_REMARK, LIFTED_ABOVE_MS_REMARK, LIFTED_GLOWING_REMARK, LIFTED_HARDENING_REMARK,
  hardnessReading, liftRemark, newQuenchWatch, resultHRC, QUENCH_FINISHED_REMARK, quenchEntry, quenchHeatTail, quenchNow, quenchVerdict, SETTLE_K,
  stationSpan, STILL_HARDENING_REMARK, stepQuench, TO_COME_HRC, tooCoolToHarden, type QuenchEntry, type QuenchNow, type QuenchVerdictKind,
  type QuenchWatch,
} from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { stockSummary } from '../src/sim/geometry';
import { criticalK } from '../src/sim/phases';
import { quenchedStations, steelPoints } from '../src/core/stations/roam';
import { resultLine } from '../src/game/narration';
import { SimEngine } from '../src/sim/simCore';
import { METALLURGY } from '../src/sim/tuning';
import { bladeSummary } from './helpers/heatTreat';

const N = BILLET.stations;
const DT = 0.05;
const HIGH = criticalK(STEELS.highCarbon.carbonPct);
const STEEL = { ac1K: HIGH.ac1, msK: HIGH.ms, noseK: METALLURGY.noseK };

const entry = (patch: Partial<QuenchEntry> = {}): QuenchEntry => ({ hardening: true, late: new Uint8Array(N), thickEnd: true, hotEnough: true, wentInK: 1200, ...patch });
/** The stations now; settled (nothing more to come) unless `patch` says otherwise. */
const now = (hottestK: number, hardestHRC = 62.4, patch: Partial<QuenchNow> = {}): QuenchNow =>
  ({ hottestK, hardestHRC, settledHRC: hardestHRC, lateSoftM: 0, settled: hottestK <= HIGH.ms - SETTLE_K, ...patch });

describe('the quench verdict rule', () => {
  it('a blade that went in late is told why as soon as 2 cm of it has turned soft', () => {
    // The thin blade turned to pearlite while the thick end is still hot.
    const soft = now(900, 51, { lateSoftM: 0.12 });
    expect(quenchVerdict(entry(), soft, STEEL)).toEqual({ kind: 'cooled', text: COOLED_REMARK });
    expect(COOLED_REMARK).toMatch(/^Part of it had cooled below critical heat before it went in/);
    // Not for a station at the edge of the fire.
    expect(quenchVerdict(entry(), { ...soft, lateSoftM: 0.012 }, STEEL)!.kind).toBe('leaveIn');
    // Said once; the watch then goes on to the hardness, which can be no better than partly hardened.
    expect(quenchVerdict(entry(), soft, STEEL, new Set(['cooled']))!.kind).toBe('leaveIn');
    expect(quenchVerdict(entry(), now(340, 62, { lateSoftM: 0.12 }), STEEL, new Set(['cooled'])))
      .toEqual({ kind: 'hard', text: 'Only partly hardened: about 62 HRC at its hardest.' });
  });

  it('says to leave it in until the hottest station under the quench passes the hardening point', () => {
    expect(quenchVerdict(entry(), now(1000), STEEL)).toEqual({ kind: 'leaveIn', text: LEAVE_IN_REMARK });
    expect(quenchVerdict(entry(), now(HIGH.ms + 1), STEEL)!.text).toBe(LEAVE_IN_REMARK);
    expect(LEAVE_IN_REMARK).toBe('Leave it in: the thick end is still too hot to be hard, and may come out softer.');
    expect(quenchVerdict(entry({ thickEnd: false }), now(700), STEEL)!.text).toMatch(/^Leave it in: it is still too hot to be hard/);
  });

  it('then that it is still hardening, until the hottest is well below Ms and less than 1 HRC is to come (C6, round 3)', () => {
    const still = { kind: 'leaveIn', text: STILL_HARDENING_REMARK };
    expect(STILL_HARDENING_REMARK).toBe('Leave it in: it is still hardening.');
    expect(quenchVerdict(entry(), now(HIGH.ms - 1), STEEL)).toEqual(still);
    expect(quenchVerdict(entry(), now(HIGH.ms - SETTLE_K + 1), STEEL)).toEqual(still);
    // Cold enough, but martensite is still to form: an even blade reads 6-7 HRC short here.
    const cold = (hardestHRC: number) => now(HIGH.ms - SETTLE_K - 1, hardestHRC, { settledHRC: 62.4 });
    expect(quenchVerdict(entry(), cold(56), STEEL)).toEqual(still);
    expect(quenchVerdict(entry(), cold(62.4 - TO_COME_HRC), STEEL)).toEqual(still);
    // The number said is the settled one.
    expect(quenchVerdict(entry(), cold(62.4 - TO_COME_HRC * 0.9), STEEL)).toEqual({ kind: 'hard', text: 'Hard: about 62 HRC at the edge.' });
    // Only the tip under: a blade's edge, along its side, stays soft (review of round 6).
    expect(quenchVerdict(entry(), { ...cold(62.4), tipOnly: true }, STEEL)!.text).toBe('Hard: about 62 HRC at the tip.');
    expect(quenchVerdict(entry(), now(340, 43.8, { settledHRC: 44.2 }), STEEL)!.text).toBe('Only partly hardened: about 44 HRC at its hardest.');
    expect(quenchVerdict(entry(), now(340, 12), STEEL)!.text).toBe('It stayed soft.');
    // Steel staying soft is not "still hardening": it waits quietly for its verdict.
    expect(quenchVerdict(entry(), now(HIGH.ms - 10, 12), STEEL)).toBeNull();
    // Said once.
    expect(quenchVerdict(entry(), cold(62.4), STEEL, new Set(['hard']))).toBeNull();
  });

  it('in hand, nothing tells it to stay in, and the verdict comes when it settles (round 3)', () => {
    const inHand = (n: QuenchNow) => quenchVerdict(entry(), n, STEEL, new Set(), true);
    expect(inHand(now(1000))).toBeNull();
    expect(inHand(now(HIGH.ms - 10, 55, { settledHRC: 62 }))).toBeNull();
    expect(inHand(now(HIGH.ms - SETTLE_K - 1, 61.5, { settledHRC: 62.2 }))).toEqual({ kind: 'hard', text: 'Hard: about 62 HRC at the edge.' });
    expect(inHand(now(900, 51, { lateSoftM: 0.12 }))).toEqual({ kind: 'cooled', text: COOLED_REMARK });
    // Cooling in the air takes minutes: well below Ms it says what it will be once cold.
    expect(inHand(now(HIGH.ms - SETTLE_K - 1, 57, { settledHRC: 63.6 })))
      .toEqual({ kind: 'hard', text: 'Hard: about 64 HRC at the edge once cold.' });
    expect(quenchVerdict(entry(), now(HIGH.ms - SETTLE_K - 1, 57, { settledHRC: 63.6 }), STEEL)!.kind).toBe('leaveIn');
  });

  it('says nothing about a quench that was never going to harden', () => {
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
      settledHRC: [62, 34, 64, 61],
    };
    expect(quenchNow(s, [0.01, 0.01, 0.01, 0.01], { first: 0, last: 3 }, late, STEEL))
      .toEqual({ hottestK: 900, hardestHRC: 63, settledHRC: 64, softestHRC: 64, lateSoftM: 0.01, settled: false });
  });

  it('is settled once no station holding live austenite is above Ms − 60 K, whatever the heat of the rest (3b)', () => {
    const read = (surfaceK: number[], austenite: number[]) => hardnessReading(
      { surfaceK, austenite, martensite: [0, 0.9, 0.9], hardnessHRC: [22, 60, 60], settledHRC: [22, 62, 62] }, { first: 0, last: 2 }, STEEL);
    // Hot from the fire: its austenite reads as 22 HRC, but it is not settled, so the result line gives no number.
    expect(read([1100, 340, 340], [1, 0.1, 0.1])).toEqual({ settled: false, hardestHRC: 60, settledHRC: 62, softestHRC: 62 });
    expect(resultHRC(read([1100, 340, 340], [1, 0.1, 0.1]))).toBeNull();
    // A hot station with no live austenite left (tempered, or turned soft) does not hold it up.
    expect(resultHRC(read([700, 340, 340], [0.1, 0.1, 0.1]))).toBe(62);
    expect(read([HIGH.ms - SETTLE_K + 1, 340, 340], [0.3, 0.1, 0.1]).settled).toBe(false);
    expect(read([HIGH.ms - SETTLE_K, 340, 340], [0.3, 0.1, 0.1]).settled).toBe(true);
  });
});

const forging = (patch: Partial<PieceStatus> = {}): PieceStatus => ({ worked: true, finished: false, decorativeGrip: false, ...patch });
const texts = (effects: ReturnType<typeof stepQuench>['effects']) => effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));
const finishes = (effects: ReturnType<typeof stepQuench>['effects']) =>
  effects.some((e) => e.type === 'status' && e.patch.finished === true && e.patch.decorativeGrip === false);

describe('the quench watch (review C6, C8)', () => {
  it('gives the hardness once less than 1 HRC is still to come, however slowly it cools (round 3)', () => {
    let watch = newQuenchWatch(entry({ thickEnd: false }));
    const at = (hardestHRC: number) => {
      const out = stepQuench(watch, now(340, hardestHRC, { settledHRC: 65.1 }), { maxSurfaceK: 340, status: forging({ worked: false }), inHand: false }, STEEL);
      watch = out.watch;
      return texts(out.effects);
    };
    expect(at(63.2)).toEqual([STILL_HARDENING_REMARK]);
    expect(at(64)).toEqual([STILL_HARDENING_REMARK]);
    expect(at(64.2)).toEqual(['Hard: about 65 HRC at the edge.']);
    expect(at(64.5)).toEqual([]);
  });

  it('finishes a worked piece with the hardness, in one remark, never before it (C8)', () => {
    let watch = newQuenchWatch(entry());
    // Cold all over, but more than 1 HRC is still to come: no finish.
    for (let hrc = 50; hrc <= 61; hrc++) {
      const out = stepQuench(watch, now(340, hrc, { settledHRC: 62.4 }), { maxSurfaceK: 340, status: forging(), inHand: false }, STEEL);
      expect(finishes(out.effects)).toBe(false);
      watch = out.watch;
    }
    const out = stepQuench(watch, now(340, 62), { maxSurfaceK: 340, status: forging(), inHand: false }, STEEL);
    expect(out.effects).toEqual([
      { type: 'status', patch: { finished: true, decorativeGrip: false } },
      { type: 'remark', text: 'Hard: about 62 HRC at the edge. Finished — H adds a grip at the anvil.' },
    ]);
  });

  it('a verdict said while the bar above the bath is still hot finishes it later, once it is cold', () => {
    let watch = newQuenchWatch(entry());
    const at = (_: number, wholeK: number, status = forging()) => {
      const out = stepQuench(watch, now(340), { maxSurfaceK: wholeK, status, inHand: false }, STEEL);
      watch = out.watch;
      return out.effects;
    };
    expect(at(0, 600)).toEqual([{ type: 'remark', text: 'Hard: about 62 HRC at the edge.' }]);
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
    const step = (wholeK: number) => stepQuench(watch, now(wholeK, 10), { maxSurfaceK: wholeK, status: forging(), inHand: false }, STEEL).effects;
    expect(step(FINISH_BELOW_K + 1)).toEqual([]);
    expect(step(FINISH_BELOW_K - 1)).toEqual([
      { type: 'status', patch: { finished: true, decorativeGrip: false } }, { type: 'remark', text: QUENCH_FINISHED_REMARK },
    ]);
    expect(QUENCH_FINISHED_REMARK).toBe('Finished. Press I to inspect the piece in hand. H adds a grip at the anvil.');
  });

  it('in hand, the verdict and the finish come together once it settles, with no "leave it in" (round 3)', () => {
    let watch = newQuenchWatch(entry());
    const step = (n: QuenchNow) => {
      const out = stepQuench(watch, n, { maxSurfaceK: n.hottestK, status: forging(), inHand: true }, STEEL);
      watch = out.watch;
      return out.effects;
    };
    expect(step(now(700, 30, { settledHRC: 62 }))).toEqual([]);
    expect(step(now(HIGH.ms - 20, 55, { settledHRC: 62 }))).toEqual([]);
    expect(step(now(HIGH.ms - SETTLE_K - 1, 61.6, { settledHRC: 62.2 }))).toEqual([
      { type: 'status', patch: { finished: true, decorativeGrip: false } },
      { type: 'remark', text: 'Hard: about 62 HRC at the edge. Finished — H adds a grip at the anvil.' },
    ]);
  });
});

describe('the last word in a Journey is the file\'s, and the piece is not finished by it', () => {
  const word = (settledHRC: number, patch: Partial<QuenchEntry> = {}, said: QuenchWatch['said'] = new Set()) => {
    const watch = { ...newQuenchWatch(entry(patch)), said };
    const out = stepQuench(watch, now(340, settledHRC), { maxSurfaceK: 340, status: forging(), inHand: false, journey: true }, STEEL);
    expect(finishes(out.effects)).toBe(false);
    expect(out.watch.done).toBe(true);
    return remark(out.effects);
  };
  const remark = (effects: ReturnType<typeof stepQuench>['effects']) => effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));

  it('says how a file takes to it, and what a soft one wanted', () => {
    expect(word(59)).toEqual(['Hard: a file skates off it.']);
    expect(word(45)).toEqual(['Harder than it was, but a file still bites.']);
    // The pick at a dull orange: a player quenched it there and never knew what was wrong.
    expect(word(24, { hotEnough: false })).toEqual(['Harder than it was, but a file still bites. It wanted more heat, up to a full orange.']);
    expect(word(12, { hotEnough: false })).toEqual(['As soft as it went in: a file bites easily. It wanted more heat, up to a full orange.']);
    expect(word(12)).toEqual(['As soft as it went in: a file bites easily. There is too little carbon in it to harden.']);
    // Part of it had cooled first: that is what was wrong, whatever else was.
    expect(word(60, {}, new Set(['cooled']))).toEqual(['Harder than it was, but a file still bites. It had cooled on the way: take it straight from the fire, at a full orange.']);
    expect(word(12, { hotEnough: false }, new Set(['cooled']))).toEqual(['As soft as it went in: a file bites easily. It had cooled on the way: take it straight from the fire, at a full orange.']);
  });

  it('is one of two at most: "leave it in" once, and nothing of the part that cooled until then', () => {
    let watch = newQuenchWatch(entry());
    const said: string[] = [];
    for (const [hottestK, lateSoftM] of [[900, 0], [850, 0.03], [700, 0.03], [600, 0.03], [420, 0.03], [340, 0.03]] as const) {
      const out = stepQuench(watch, now(hottestK, 45, { lateSoftM, settled: hottestK < 440 }), { maxSurfaceK: hottestK, status: forging(), inHand: false, journey: true }, STEEL);
      watch = out.watch;
      said.push(...remark(out.effects));
    }
    expect(said).toEqual([LEAVE_IN_REMARK, 'Harder than it was, but a file still bites. It had cooled on the way: take it straight from the fire, at a full orange.']);
  });

  it('comes before the water where it would be for nothing', () => {
    const ds = new Float32Array(3).fill(0.01);
    const going = (surfaceK: number[], austenite: number[], incubation = 0) => tooCoolToHarden(
      quenchEntry({ surfaceK, austenite, incubation: surfaceK.map(() => incubation) }, [1, 1, 1], { first: 0, last: 2 }, STEEL), ds);
    expect(going([1200, 1200, 1200], [1, 1, 1])).toBe(false);
    // A dull orange, never hot enough; then hot enough once and carried about since.
    expect(going([1000, 1000, 1000], [0.3, 0.3, 0.3])).toBe(true);
    expect(going([900, 900, 900], [0.96, 0.9, 0.9], 1)).toBe(true);
    // A cold piece, or one warm from the plate, is not on its way to being hardened.
    expect(going([500, 500, 500], [0.05, 0.05, 0.05])).toBe(false);
    expect(quenchHeatTail(1033)).toBe('hottest 760 °C');
    expect(quenchHeatTail(1033, true)).toBe('hottest 760 °C, too cool to turn hard: back to the fire first');
  });
});

describe('lifting a piece out before its verdict (round 3)', () => {
  const span = { first: 0, last: 2 };
  const lift = (surfaceK: number[], austenite: number[], watch: QuenchWatch = newQuenchWatch(entry())) =>
    liftRemark(watch, { surfaceK, austenite }, span, STEEL);

  it('says what it means by the hottest station still holding live austenite', () => {
    expect(lift([400, 900, 600], [0.1, 0.9, 0.9])).toBe(LIFTED_GLOWING_REMARK);
    expect(lift([1000, 600, 600], [0.05, 0.9, 0.9])).toBe(LIFTED_ABOVE_MS_REMARK);
    expect(lift([HIGH.ms, 400, 400], [0.9, 0.3, 0.3])).toBe(LIFTED_HARDENING_REMARK);
    expect(LIFTED_HARDENING_REMARK).toBe('Out of the bath: it is cool enough to finish hardening by itself.');
    // Review 3b (c): 513 K is above Ms for 0.8 % C (496 K), whatever share of austenite is left from 0.25 up.
    expect(lift([513, 400, 400], [0.4, 0.1, 0.1])).toBe(LIFTED_ABOVE_MS_REMARK);
  });

  it('says nothing when nothing under the quench holds live austenite, whatever its heat (review 3b)', () => {
    // (a) Mild steel that went in at 923 K with its austenite already turned soft, lifted at 500 °C.
    expect(liftRemark(newQuenchWatch(entry()), { surfaceK: [773, 773, 773], austenite: [0, 0, 0.02] }, span,
      { ac1K: 1000, msK: 724, noseK: METALLURGY.noseK })).toBeNull();
    // (b) The late knife: lifted at 700 K with 0.1 austenite, 200 K above Ms.
    expect(lift([700, 700, 700], [0.1, 0.1, 0.1])).toBeNull();
  });

  it('says nothing once the verdict is said, or for a dip that was never going to harden', () => {
    expect(lift([900, 900, 900], [1, 1, 1], { entry: entry(), said: new Set(['hard']), done: false })).toBeNull();
    expect(lift([900, 900, 900], [1, 1, 1], newQuenchWatch(entry({ hardening: false })))).toBeNull();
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
  readonly steel: { ac1K: number; msK: number; noseK: number };
  readonly carbonPct: number;
  readonly grade: keyof typeof STEELS;
  status = forging();
  private bellows = restingBellows;
  private t = 0;
  private next = 0;
  private pressing = false;

  constructor(readonly g: BilletGeometrySummary, steel: keyof typeof STEELS = 'highCarbon') {
    this.lengthM = g.ds.reduce((a, b) => a + b, 0);
    const { ac1, ms } = criticalK(STEELS[steel].carbonPct);
    this.steel = { ac1K: ac1, msK: ms, noseK: METALLURGY.noseK };
    this.carbonPct = STEELS[steel].carbonPct;
    this.grade = steel;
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
   * Quench for `seconds`, reading and stepping the watch every tick as roam does, with the settled hardness projected
   * to the bath. Lifted out once `liftWhen` the last reading, the piece is told so and watched on in the air as roam does in hand. What
   * it said and when, when the piece was finished, and when the whole bar first fell below the old finish line.
   */
  quench(
    medium: 'oil' | 'tub', seconds = 120, liftWhen: (n: QuenchNow) => boolean = () => false, plunge: 'edge' | 'flat' = 'edge',
  ) {
    const placement = placementFor(medium, 0, TANG_GRIP, this.lengthM, 0, plunge);
    const span = stationSpan(this.g.ds, placement.from01, placement.to01);
    const atEntry = this.sim.snapshot();
    let watch = newQuenchWatch(quenchEntry({ surfaceK: atEntry.surfaceK, ...atEntry.phases }, this.g.area, span, this.steel));
    this.sim.handle({ type: 'placement', placement });
    const said: { atS: number; text: string; kind?: QuenchVerdictKind }[] = [];
    let finishedAtS: number | null = null, wholeColdAtS: number | null = null, lifted: string | null = null;
    /** The hardest station under the quench, every tick. */
    const hardestAt: number[] = [];
    let inHand = false, liftedAtS = NaN, last: QuenchNow | null = null;
    /** The result line's number on the tick the verdict was said (round 3b). */
    let lineHRC: number | null = null;
    for (let i = 1; i <= seconds / DT; i++) {
      if (!inHand && last && liftWhen(last)) {
        inHand = true;
        liftedAtS = (i - 1) * DT;
        const snap = this.sim.snapshot();
        lifted = liftRemark(watch, { surfaceK: snap.surfaceK, austenite: snap.phases.austenite }, span, this.steel) ?? '';
        this.to('held');
      }
      // (Read below, after this tick, as roam does.)
      this.tick(false);
      const snap = this.sim.snapshot();
      // As roam and the engine read them: one reader for the watch and the result line.
      const stations = quenchedStations(snap, STEELS[this.grade].carbonPct, inHand ? 'held' : medium);
      const reading = quenchNow(stations, this.g.ds, span, watch.entry, this.steel);
      last = reading;
      const maxSurfaceK = Math.max(...snap.surfaceK);
      hardestAt.push(reading.hardestHRC);
      const was = watch.said;
      const out = stepQuench(watch, reading, { maxSurfaceK, status: this.status, inHand }, this.steel);
      watch = out.watch;
      const kind = [...watch.said].find((k) => !was.has(k));
      if (kind === 'hard') {
        lineHRC = resultHRC(hardnessReading(stations, { first: 0, last: N - 1 }, this.steel));
      }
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
      said, verdict, finishedAtS, wholeColdAtS, hardestHRC, entry: watch.entry, lifted, liftedAtS, hardestAt, lineHRC,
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
    expect(late.said[0]!.text).toMatch(/still too hot to be hard/);
    expect(cooled.atS).toBeLessThan(5);
    // Never "Hard": however hard the thick end, the last word is that it only partly hardened, and the finish with it.
    expect(late.verdict!.text).toMatch(/^Only partly hardened: about \d+ HRC at its hardest\. Finished — H adds a grip/);
    expect(late.finishedAtS).toBe(late.verdict!.atS);
  });

  it.each(['oil', 'tub'] as const)('quenched promptly in the %s, it says how hard, settled, and finishes with it', (medium) => {
    const prompt = knife(1300).quench(medium, 120);
    expect(prompt.said.some((s) => s.text === COOLED_REMARK)).toBe(false);
    expect(prompt.said[0]!.text).toMatch(/still too hot to be hard/);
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

  // Round 3 (README, Harden): mild steel hardens only partly, about 30-45 HRC in water and 10-25 in oil. Measured:
  // stock 32.9 and a 4 mm blade 43.6 in the tub, 9.9 and 21.1 in the oil.
  it.each([
    ['stock in the tub', stockSummary(), 150, 'tub', 30, 41],
    ['a 4 mm blade in the tub', bladeSummary(), 40, 'tub', 40, 46],
    ['stock in the oil', stockSummary(), 150, 'oil', 9, 15],
    ['a 4 mm blade in the oil', bladeSummary(), 40, 'oil', 20, 27],
  ] as const)('mild %s comes out partly hard', (_, g, heatS, medium, low, high) => {
    const q = heated(g, heatS, 'mild').quench(medium, 200);
    expect(q.hardestHRC).toBeGreaterThan(low);
    expect(q.hardestHRC).toBeLessThan(high);
  });
});

describe('24 mm high-carbon stock laid flat in the tub (round 3, "still hardening" at 90 °C in the explorer run)', () => {
  // Measured: the hottest station under the water sits at the water line, warmed from the bar above it, and hangs
  // near 90-100 °C for a minute; the hardest station is 63.15 HRC at 23 s and ends at 65.1. The old rise-rate test
  // did pass (at 35 s), so it was not stuck: at 23 s 2 HRC truly was still to come.
  it('gives its verdict once less than about 1 HRC is still to come, with the final number', () => {
    const q = heated(stockSummary(), 150).quench('tub', 300, undefined, 'flat');
    const at = (s: number) => q.hardestAt[Math.round(s / DT) - 1]!;
    expect(q.hardestHRC - at(23)).toBeGreaterThan(1.5);
    expect(q.said.some((s) => s.text === STILL_HARDENING_REMARK && s.atS < 23)).toBe(true);
    // Said within a second of the bar coming within 1 HRC of where it ends, with that number.
    const doneS = (q.hardestAt.findIndex((h) => q.hardestHRC - h < 1) + 1) * DT;
    expect(q.verdict!.text).toMatch(/^Hard: about \d+ HRC at the edge\. Finished/);
    expect(q.saidHRC).toBe(Math.round(q.hardestHRC));
    expect(Math.abs(q.verdict!.atS - doneS)).toBeLessThanOrEqual(1);
  });
});

describe('lifted out of the oil before the verdict (round 3)', () => {
  // Measured: the knife lifted at 240 °C (17 K above Ms) hears its verdict in hand at 183 s ("about 64 once cold",
  // the result line 64.1), ending at 63.55 against 62.85 left in the oil; a 30 × 4 mm blade lifted at 650 °C at 383 s, at 450 °C at 321 s.
  // The air's own low temper over those minutes takes up to 1.2 HRC off the number said, so in hand it is held to
  // 1.5. The runs are long (15 minutes of sim time), so they get their own timeout.
  it('the knife lifted at 240 °C, just above Ms, hears so, then its verdict and finish in hand, and the result line agrees', () => {
    const left = knife(1300).quench('oil', 200);
    const q = knife(1300).quench('oil', 900, (n) => n.hottestK <= 240 + 273.15);
    expect(q.lifted).toBe(LIFTED_ABOVE_MS_REMARK);
    expect(q.said.every((s) => s.atS <= q.liftedAtS || s.text !== STILL_HARDENING_REMARK)).toBe(true);
    expect(q.verdict!.atS).toBeGreaterThan(q.liftedAtS);
    expect(q.verdict!.text).toMatch(/^Hard: about \d+ HRC at the edge once cold\. Finished — H adds a grip at the anvil\.$/);
    expect(q.finishedAtS).toBe(q.verdict!.atS);
    // Review 3b: the result line's number, read the same way over the whole bar, is the verdict's.
    expect(Math.round(q.lineHRC!)).toBe(q.saidHRC);
    expect(resultLine('held', { worked: true, finished: true, decorativeGrip: false }, 0.3, q.lineHRC)).toMatch(new RegExp(`about ${q.saidHRC} HRC$`));
    // It did harden in the air: the number said is the one it ends at, near the one left in the oil.
    expect(Math.abs(q.saidHRC - q.hardestHRC)).toBeLessThanOrEqual(1.5);
    expect(q.hardestHRC).toBeGreaterThan(left.hardestHRC - 1);
  }, 30_000);

  it('a blade lifted below Ms hears that it finishes hardening in the air', () => {
    const q = heated(bladeSummary(), 40).quench('oil', 900, (n) => n.hottestK <= HIGH.ms - 5);
    expect(q.lifted).toBe(LIFTED_HARDENING_REMARK);
    expect(q.verdict!.atS).toBeGreaterThan(q.liftedAtS);
    expect(Math.abs(q.saidHRC - q.hardestHRC)).toBeLessThanOrEqual(1.5);
    expect(Math.round(q.lineHRC!)).toBe(q.saidHRC);
  }, 30_000);

  it('a blade lifted glowing is told part of it will go soft, and the verdict in hand says so', () => {
    const q = heated(bladeSummary(), 40).quench('oil', 900, (n) => n.hottestK <= 650 + 273.15);
    expect(q.lifted).toBe(LIFTED_GLOWING_REMARK);
    expect(q.verdict!.atS).toBeGreaterThan(q.liftedAtS);
    expect(Math.abs(q.saidHRC - q.hardestHRC)).toBeLessThanOrEqual(1.5);
  }, 30_000);

  it('a blade lifted well above Ms is told it may come out less hard', () => {
    const q = heated(bladeSummary(), 40).quench('oil', 900, (n) => n.hottestK <= 450 + 273.15);
    expect(q.lifted).toBe(LIFTED_ABOVE_MS_REMARK);
    expect(Math.abs(q.saidHRC - q.hardestHRC)).toBeLessThanOrEqual(1.5);
  }, 30_000);
});

describe('the result line under a finished piece (review 3b)', () => {
  it('a finished mild bar still hot from the fire gives no hardness, its austenite is not one', () => {
    const sim = new SimEngine();
    const g = stockSummary();
    sim.handle({ type: 'reset', geometry: g, carbonPct: STEELS.mild.carbonPct });
    sim.bar.surfaceK.fill(1100);
    sim.bar.coreK.fill(1100);
    sim.phases.austenite.fill(1);
    sim.step();
    const snap = sim.snapshot();
    expect(Math.max(...snap.hardnessHRC)).toBeGreaterThan(20);
    const reading = hardnessReading(quenchedStations(snap, STEELS['mild'].carbonPct, 'held'), { first: 0, last: N - 1 }, steelPoints(STEELS['mild'].carbonPct));
    expect(resultHRC(reading)).toBeNull();
    const done = { worked: true, finished: true, decorativeGrip: false };
    expect(resultLine('held', done, 0.3, resultHRC(reading))).toBe('Finished  ·  30.0 cm  ·  Bare metal');
  });
});
