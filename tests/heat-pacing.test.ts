/** docs/15 F4 and F5: longer heats at the anvil, and a bed and bellows that ask for fewer pumps. */
import { describe, expect, it } from 'vitest';
import { BILLET, burnPointK, STEELS } from '../src/contracts/constants';
import { BELLOWS, restingBellows, stepBellows, type BellowsState } from '../src/game/bellows';
import { TANG_GRIP } from '../src/game/grip';
import { followRise, narrate, type HeatFacts, type HeatRise } from '../src/game/narration';
import { BELLOWS_PROMPT, placementFor, promptFor } from '../src/game/session';
import { stockSummary } from '../src/sim/geometry';
import { SimEngine } from '../src/sim/simCore';
import { bedTargetK } from '../src/sim/hearth';
import { ANVIL, HEARTH, PLATE } from '../src/sim/tuning';
import { bladeSummary } from './helpers/heatTreat';

const DT = 0.05;
const TIP = BILLET.stations - 1;
const WORKING_K = 1350;

/** Seconds for the middle of a bar, uniformly at 1250 K and lying whole on the anvil, to fall to `belowK`. */
function anvilFallS(geometry: ReturnType<typeof stockSummary>, belowK: number): number {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry, carbonPct: STEELS.mild.carbonPct });
  sim.bar.surfaceK.fill(1250);
  sim.bar.coreK.fill(1250);
  sim.handle({ type: 'placement', placement: { medium: 'anvil', from01: 0, to01: 1, airSpeed: 0 } });
  const mid = BILLET.stations >> 1;
  for (let t = DT; t < 300; t += DT) {
    sim.step();
    if ((sim.bar.surfaceK[mid]! + sim.bar.coreK[mid]!) / 2 < belowK) return t;
  }
  return Infinity;
}

/** A smith working the bellows: one full press and release every 1/rate s, tick by tick into the sim. */
class Smith {
  bellows: BellowsState = restingBellows;
  pumps = 0;
  t = 0;
  nextAt = 0;
  pressing = false;
  constructor(readonly sim: SimEngine, private readonly rate = 0.9) {}

  tick(pumping: boolean): void {
    if (pumping && !this.pressing && this.t >= this.nextAt) {
      this.pressing = true;
      this.pumps++;
      this.nextAt = this.t + 1 / this.rate;
    }
    if (this.pressing && this.bellows.position01 >= 1) this.pressing = false;
    this.bellows = stepBellows(this.bellows, this.pressing, DT);
    this.sim.handle({ type: 'airflow', flow01: this.bellows.flow01 });
    this.sim.step();
    this.t += DT;
  }
}

function litForge(carbonPct: number, heatGain: number): Smith {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct });
  sim.handle({ type: 'settings', heatGain, realDamage: false });
  sim.handle({ type: 'ignite' });
  return new Smith(sim);
}

/** Pump steadily for 90 s, then report the flow over the last 30 s and the hottest the bed got. */
function steadyRhythm(carbonPct: number) {
  const smith = litForge(carbonPct, 3.5);
  let flowSum = 0, flowN = 0, minFlow = Infinity, maxFlow = 0, maxBedK = 0;
  for (let i = 0; i < 120 / DT; i++) {
    smith.tick(true);
    if (smith.t <= 90) continue;
    const f = smith.bellows.flow01;
    flowSum += f; flowN++; minFlow = Math.min(minFlow, f); maxFlow = Math.max(maxFlow, f);
    maxBedK = Math.max(maxBedK, smith.sim.hearth.bedK);
  }
  return { meanFlow: flowSum / flowN, minFlow, maxFlow, maxBedK };
}

/**
 * Settle a bed on steady pumping, leave it idle for `idleS`, then put a stock bar that has cooled to 1000 K in the
 * coals and pump at 0.9 strokes/s until its tip is at working heat. `maxPumps` stops pumping after that many.
 */
function reheat(idleS: number, heatGain: number, maxPumps = Infinity, windowS = 150) {
  const smith = litForge(STEELS.mild.carbonPct, heatGain);
  for (let i = 0; i < 90 / DT; i++) smith.tick(true);
  for (let i = 0; i < idleS / DT; i++) smith.tick(false);
  const { sim } = smith;
  const bedK = sim.hearth.bedK;
  sim.bar.surfaceK.fill(1000);
  sim.bar.coreK.fill(1000);
  sim.handle({ type: 'placement', placement: { medium: 'hearth', from01: 0.35, to01: 1, airSpeed: 0 } });
  smith.pumps = 0;
  smith.t = 0;
  smith.nextAt = 0;
  while (smith.t < windowS && sim.bar.surfaceK[TIP]! < WORKING_K) smith.tick(smith.pumps < maxPumps || smith.pressing);
  return { reached: sim.bar.surfaceK[TIP]! >= WORKING_K, pumps: smith.pumps, seconds: smith.t, bedK };
}

describe('F4: the anvil takes its heat more slowly', () => {
  it('halves the anvil contact conductance and leaves the temper plate alone', () => {
    expect(ANVIL.hContact).toBe(700);
    expect(PLATE.hContact).toBe(1400);
  });

  // Measured at hContact 700: stock 26.9 s to cherry (was 15.6 s at 1400), 70.7 s to the plastic floor (was 40.4);
  // a 4x30 mm tip 8.8 s (was 5.0 s) and 23.4 s (was 13.0 s).
  it('keeps fresh 24 mm stock above cherry for 25-29 s and above the plastic floor for 66-75 s', () => {
    expect(anvilFallS(stockSummary(), 1073)).toBeGreaterThan(25);
    expect(anvilFallS(stockSummary(), 1073)).toBeLessThan(29);
    expect(anvilFallS(stockSummary(), 850)).toBeGreaterThan(66);
    expect(anvilFallS(stockSummary(), 850)).toBeLessThan(75);
  });

  it('keeps a 4 mm tip above cherry for 8-9.6 s and above the plastic floor for 21-26 s', () => {
    const tip = bladeSummary(0.03, 0.004);
    expect(anvilFallS(tip, 1073)).toBeGreaterThan(8);
    expect(anvilFallS(tip, 1073)).toBeLessThan(9.6);
    expect(anvilFallS(tip, 850)).toBeGreaterThan(21);
    expect(anvilFallS(tip, 850)).toBeLessThan(26);
  });

  it('gives the same times at both Heating paces: the anvil does not use the heat gain', () => {
    const at = (heatGain: number) => {
      const sim = new SimEngine();
      sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct: 0.2 });
      sim.handle({ type: 'settings', heatGain, realDamage: false });
      sim.bar.surfaceK.fill(1250);
      sim.bar.coreK.fill(1250);
      sim.handle({ type: 'placement', placement: { medium: 'anvil', from01: 0, to01: 1, airSpeed: 0 } });
      for (let i = 0; i < 20 / DT; i++) sim.step();
      return sim.bar.surfaceK[TIP]!;
    };
    expect(at(1)).toBeCloseTo(at(3.5), 6);
  });
});

describe('F5: the bellows and the bed', () => {
  it('a steady 0.9 strokes/s still settles near flow 0.68, with the pulses evened out', () => {
    const { meanFlow, minFlow, maxFlow } = steadyRhythm(STEELS.mild.carbonPct);
    expect(meanFlow).toBeGreaterThan(0.66);
    expect(meanFlow).toBeLessThan(0.7);
    // Measured 0.588-0.763 at smoothing 3 s (0.498-0.839 at 1.5 s): the ripple is narrower.
    expect(maxFlow - minFlow).toBeLessThan(0.25);
  });

  it('one stroke keeps blowing: its flow falls to half in about smoothingS · ln 2', () => {
    let b = restingBellows;
    while (b.position01 < 1) b = stepBellows(b, true, DT);
    let peak = b.flow01;
    for (let i = 0; i < 4; i++) { b = stepBellows(b, false, DT); peak = Math.max(peak, b.flow01); }
    let s = 0;
    while (b.flow01 > peak / 2) { b = stepBellows(b, false, DT); s += DT; }
    expect(BELLOWS.smoothingS).toBe(3);
    expect(s).toBeGreaterThan(1.8);
    expect(s).toBeLessThan(2.4);
  });

  it('the bed holds its heat between heats', () => {
    expect(HEARTH.fallTauS).toBe(120);
    const hot = reheat(0, 3.5).bedK;
    // 30 s idle leaves the bed above 1350 K (it was 1138 K at fallTauS 25) and 60 s above 1250 K (1007 K).
    expect(reheat(30, 3.5, 0, 1).bedK).toBeGreaterThan(1380);
    expect(reheat(60, 3.5, 0, 1).bedK).toBeGreaterThan(1280);
    expect(hot).toBeGreaterThan(1500);
  });

  // Measured (docs/15 F5): continuous pumping to 1350 K at the tip, from a hot bed / 30 s idle / 60 s idle,
  // Workshop 13/19/21 pumps (was 13/21/23). The floor is the time the bar needs in the coals, about 14 s at 0.9 strokes/s.
  it('reheats within the measured pump counts at Workshop pace (continuous pumping)', () => {
    const [hot, idle30, idle60] = [0, 30, 60].map((idle) => reheat(idle, 3.5));
    for (const r of [hot, idle30, idle60]) expect(r.reached).toBe(true);
    expect(hot.pumps).toBeLessThanOrEqual(14);
    expect(idle30.pumps).toBeLessThanOrEqual(20);
    expect(idle60.pumps).toBeLessThanOrEqual(22);
  });

  // Measured: pumping a few times and then leaving the bar in the coals, 30 s idle needs 13 pumps (was 20) and 60 s idle 15 (was 22).
  it('a bar left in a bed that has not been pumped for 30 s needs at most 14 pumps, then no more', () => {
    expect(reheat(30, 3.5, 14, 45).reached).toBe(true);
    expect(reheat(60, 3.5, 16, 45).reached).toBe(true);
    expect(reheat(30, 3.5, 6, 45).reached).toBe(false);
  });

  it('pumps a hot bed up to working heat with a couple of pumps and then waiting', () => {
    expect(reheat(0, 3.5, 3, 45).reached).toBe(true);
  });

  // Measured at smoothing 3 s, fallTauS 120: the hottest the bed gets at a steady 0.9 strokes/s is 1532 K
  // (1526 K before). Mild steel burns at 1620 K and high-carbon at 1560 K (replay fix B2 below).
  it('the bed at a steady rhythm stays below the burn point of mild steel and within 10 K of the old peak', () => {
    const mild = steadyRhythm(STEELS.mild.carbonPct).maxBedK;
    expect(mild).toBeLessThan(burnPointK(STEELS.mild.carbonPct) - 70);
    expect(mild).toBeLessThanOrEqual(1526 + 10);
    const high = steadyRhythm(STEELS.highCarbon.carbonPct).maxBedK;
    expect(high).toBeLessThanOrEqual(1526 + 10);
  });
});

/**
 * A high-carbon 30 × 4 mm blade buried at full depth (as `placementFor` puts it) in a bed settled at `rate`
 * strokes/s, pumped at that rate for `seconds`: whether any station passed its burn point, and the hottest surface.
 */
function bladeInFire(rate: number, seconds: number, opts: BladeOptions = {}) {
  const carbonPct = opts.carbonPct ?? STEELS.highCarbon.carbonPct;
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: opts.geometry ?? bladeSummary(), carbonPct });
  sim.handle({ type: 'settings', heatGain: 3.5, realDamage: false });
  sim.handle({ type: 'ignite' });
  const smith = new Smith(sim, rate);
  for (let i = 0; i < 60 / DT; i++) smith.tick(true);
  sim.handle({ type: 'placement', placement: placementFor('hearth', 0, TANG_GRIP, 0.3, 0) });
  const burnK = burnPointK(carbonPct);
  let burnt = false, maxK = 0, rise: HeatRise | null = null;
  let burntAtS: number | null = null;
  /** When the sparks warning would be said (B1), each read as the engine reads it, by its time in the fire. */
  const sparksAtS: number[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    smith.tick(true);
    const snap = sim.snapshot();
    const hottestK = Math.max(...snap.surfaceK);
    rise = followRise(rise, snap.generation, snap.tick, hottestK);
    const facts: HeatFacts = {
      burning: snap.burning, maxSurfaceK: hottestK, marginK: hottestK - burnK, riseKps: rise.riseKps,
      bedMarginK: snap.bedK - burnK,
    };
    const t = (i + 1) * DT;
    if (narrate(facts, 'hearth').some((e) => e.type === 'remark' && e.key === 'nearBurn')) sparksAtS.push(t);
    if (snap.burning && burntAtS === null) burntAtS = t;
    burnt ||= snap.burning;
    maxK = Math.max(maxK, hottestK);
  }
  return { burnt, maxK, burntAtS, sparksAtS };
}

interface BladeOptions {
  carbonPct?: number;
  geometry?: ReturnType<typeof bladeSummary>;
}

describe('replay fix B2: the burn point 1640 − 100·C (docs/16)', () => {
  it('puts mild steel at 1620 K and high-carbon at 1560 K', () => {
    expect(burnPointK(STEELS.mild.carbonPct)).toBeCloseTo(1620, 9);
    expect(burnPointK(STEELS.highCarbon.carbonPct)).toBeCloseTo(1560, 9);
  });

  it('a steady 0.9 strokes/s does not burn a high-carbon blade in 120 s; hard pumping at 1.3 does', () => {
    const steady = bladeInFire(0.9, 120);
    expect(steady.burnt).toBe(false);
    expect(steady.maxK).toBeLessThan(burnPointK(STEELS.highCarbon.carbonPct));
    expect(bladeInFire(1.3, 120).burnt).toBe(true);
  });
});

// Measured (lookahead 3 s, sparks band 20 K): pumped at 1.3 strokes/s the 30 × 4 blade burns 10.8 s into the heat
// and hears the sparks at 5.4 s; at 1.1, 15.85 s and 10.25 s. At a steady 0.9 it settles 29 K short of the burn
// point, with the bed 29 K short too, and hears nothing in the whole heat.
describe('replay fix B1: the sparks warn ahead of a bar heading for its burn point', () => {
  it.each([1.3, 1.1])('a high-carbon blade pumped at %d strokes/s hears it at least 2 s before it burns', (rate) => {
    const { burntAtS, sparksAtS } = bladeInFire(rate, 40);
    expect(burntAtS).not.toBeNull();
    expect(sparksAtS.length).toBeGreaterThan(0);
    expect(burntAtS! - sparksAtS[0]!).toBeGreaterThanOrEqual(2);
    // And not before the bar is past orange: it is a warning, not a greeting.
    expect(burntAtS! - sparksAtS[0]!).toBeLessThan(8);
  });

  it('a high-carbon blade at a steady 0.9 strokes/s never hears it, in the first 30 s or after', () => {
    const steady = bladeInFire(0.9, 120);
    expect(steady.burnt).toBe(false);
    expect(steady.sparksAtS).toEqual([]);
  });

  it('nor does a 1 mm one, which heats fast enough to fool a straight-line forecast: the bed caps it', () => {
    expect(bladeInFire(0.9, 60, { geometry: bladeSummary(0.03, 0.001) }).sparksAtS).toEqual([]);
  });

  it('mild steel at a steady 0.9 strokes/s never hears it', () => {
    const mild = bladeInFire(0.9, 120, { carbonPct: STEELS.mild.carbonPct });
    expect(mild.burnt).toBe(false);
    expect(mild.sparksAtS).toEqual([]);
  });
});

// docs/18 H4 (regression): the handle travelled only while the button was held, so an 80 ms click was a fifth of a
// stroke. Played that way, a cold fire took a mild bar to orange in 85 s or more, and never to 1300 K.
describe('H4: a click is a full bellows stroke', () => {
  /** Air delivered (the flow's integral over `seconds`) by one press held `holdS` from a raised handle. */
  const airFrom = (holdS: number, seconds = 30) => {
    let b = restingBellows, air = 0;
    for (let t = 0; t < seconds; t += DT) {
      b = stepBellows(b, t < holdS - 1e-9, DT);
      air += b.flow01 * DT;
    }
    return { air, b };
  };

  it('the bellows prompt says a click is a full stroke', () => {
    expect(promptFor({ location: 'held', lit: true }, 'bellows')).toBe(BELLOWS_PROMPT);
    expect(BELLOWS_PROMPT).toBe('Left mouse — pump the bellows: each click is a full stroke; keep a slow, steady rhythm');
  });

  it('an 80 ms click delivers the same air as a full press, and the handle comes back up', () => {
    const full = airFrom(1 / BELLOWS.pressRate + DT);
    const click = airFrom(0.08);
    expect(click.air).toBeCloseTo(full.air, 6);
    expect(click.b).toMatchObject({ position01: 0, stroking: false });
    // Held at the bottom it stays there until let go, as before.
    let b = restingBellows;
    for (let t = 0; t < 2; t += DT) b = stepBellows(b, true, DT);
    expect(b).toMatchObject({ position01: 1, stroking: false });
    expect(stepBellows(b, false, DT).position01).toBeLessThan(1);
  });

  /** A cold fire lit with a mild stock bar in it at Workshop pace, clicked (80 ms) `perS` times a second. */
  function clickToOrange(perS: number) {
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct: STEELS.mild.carbonPct });
    sim.handle({ type: 'settings', heatGain: 3.5, realDamage: false });
    sim.handle({ type: 'ignite' });
    sim.handle({ type: 'placement', placement: placementFor('hearth', 0, TANG_GRIP, 0.3, 0) });
    let b = restingBellows, clicks = 0, t = 0, next = 0, until = -1, flowSum = 0, n = 0;
    while (t < 300 && sim.bar.surfaceK[TIP]! < 1170) {
      if (t >= next - 1e-9) {
        clicks++;
        until = t + 0.08;
        next = t + 1 / perS;
      }
      b = stepBellows(b, t < until - 1e-9, DT);
      sim.handle({ type: 'airflow', flow01: b.flow01 });
      sim.step();
      flowSum += b.flow01;
      n++;
      t += DT;
    }
    return { clicks, seconds: t, meanFlow: flowSum / n, bedK: sim.hearth.bedK };
  }

  it('about 31 quick clicks at 0.9 a second take a cold-fire mild bar to orange at Workshop pace', () => {
    const r = clickToOrange(0.9);
    expect(r.clicks).toBeGreaterThanOrEqual(28);
    expect(r.clicks).toBeLessThanOrEqual(34);
    expect(r.seconds).toBeLessThan(40);
  });

  it('clicking as fast as the hand can still over-pumps into the cold blast', () => {
    // At the game's frame rate. Measured: 1.5-4 clicks a second give a flow of 1.08-1.16 (bed target 1400-1560 K,
    // against 1669 K for a steady 1.2); at 5 a second the 80 ms holds keep the handle at the bottom (1.01).
    const meanFlow = (perS: number) => {
      const dt = 1 / 60;
      let b = restingBellows, sum = 0, n = 0;
      for (let t = 0; t < 60; t += dt) {
        b = stepBellows(b, (t % (1 / perS)) < 0.08 - 1e-9, dt);
        if (t > 30) { sum += b.flow01; n++; }
      }
      return sum / n;
    };
    for (const perS of [1.5, 2, 3, 4]) {
      expect(meanFlow(perS)).toBeGreaterThan(HEARTH.peakFlow);
      expect(bedTargetK(meanFlow(perS))).toBeLessThan(bedTargetK(meanFlow(1.2)) - 100);
    }
    expect(meanFlow(5)).toBeGreaterThan(HEARTH.peakFlow);
    expect(meanFlow(0.9)).toBeLessThan(0.8);
  });
});
