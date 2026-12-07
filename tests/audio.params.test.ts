import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { CEILING, fillBrown, limiterCurve } from '../src/audio/graph';
import {
  createPoissonClock,
  flintScrapes,
  hearthLevels,
  MODE_RATIOS,
  quenchLevels,
  strikeVoice,
} from '../src/audio/params';

/** Deterministic generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('strikeVoice', () => {
  const cold = strikeVoice(TEMP_K.ambient, 0.5, false);
  const hot = strikeVoice(TEMP_K.orange, 0.5, false);

  it('rings cold steel with the documented partials and a long tail', () => {
    const f0 = cold.modes[0]!.freqHz;
    cold.modes.forEach((mode, i) => expect(mode.freqHz / f0).toBeCloseTo(MODE_RATIOS[i]!, 6));
    expect(MODE_RATIOS).toEqual([1, 2.76, 5.4, 8.93]);
    expect(cold.modes[0]!.decayS).toBeGreaterThan(1);
    expect(cold.softness).toBe(0);
  });

  it('makes hot steel a short, dull, lower thuck', () => {
    expect(hot.modes[0]!.decayS).toBeLessThan(0.1);
    expect(hot.modes[0]!.freqHz / cold.modes[0]!.freqHz).toBeCloseTo(0.82, 6);
    expect(hot.thud.gain).toBeGreaterThan(cold.thud.gain);
    expect(hot.contact.freqHz).toBeLessThan(cold.contact.freqHz);
    // The high partials are damped far more than the fundamental.
    expect(hot.modes[3]!.gain / cold.modes[3]!.gain).toBeLessThan(hot.modes[0]!.gain / cold.modes[0]!.gain);
  });

  it('softens steadily as the steel heats', () => {
    const decays = [293, 850, 950, 1073, 1273].map((t) => strikeVoice(t, 0.5, false).modes[0]!.decayS);
    for (let i = 1; i < decays.length; i++) expect(decays[i]!).toBeLessThan(decays[i - 1]!);
  });

  it('sets loudness from energy', () => {
    const gains = [0, 0.5, 1].map((e) => strikeVoice(293, e, false).modes[0]!.gain);
    expect(gains[0]).toBeGreaterThan(0);
    expect(gains[1]).toBeGreaterThan(gains[0]!);
    expect(gains[2]).toBeGreaterThan(gains[1]!);
    expect(strikeVoice(293, 7, false)).toEqual(strikeVoice(293, 1, false));
  });

  it('adds a clink only for a cold-work blow', () => {
    expect(strikeVoice(600, 0.5, false).clink).toBeNull();
    expect(strikeVoice(600, 0.5, true).clink).not.toBeNull();
  });

  it('never produces a non-finite number from bad input', () => {
    const voice = strikeVoice(Number.NaN, Number.POSITIVE_INFINITY, true);
    const numbers = JSON.stringify(voice);
    expect(numbers).not.toContain('null');
  });
});

describe('continuous levels', () => {
  it('is silent when the hearth is unlit and the bellows are still', () => {
    const levels = hearthLevels(0, 0);
    expect([levels.rumbleGain, levels.roarGain, levels.hissGain, levels.cracklesPerS]).toEqual([0, 0, 0, 0]);
  });

  it('hisses on a cold hearth without any fire sound', () => {
    const levels = hearthLevels(0, 1);
    expect(levels.hissGain).toBeGreaterThan(0);
    expect(levels.rumbleGain + levels.roarGain + levels.cracklesPerS).toBe(0);
  });

  it('scales fire and air', () => {
    expect(hearthLevels(1, 0).rumbleGain).toBeGreaterThan(hearthLevels(0.3, 0).rumbleGain);
    expect(hearthLevels(1, 0).cracklesPerS).toBeGreaterThan(hearthLevels(0.3, 0).cracklesPerS);
    expect(hearthLevels(0, 1).hissGain).toBeGreaterThan(hearthLevels(0, 0.3).hissGain);
  });

  it('quench follows boil and goes quiet at zero', () => {
    expect(quenchLevels(0)).toMatchObject({ hissGain: 0, seetheGain: 0, bubblesPerS: 0, bubbleGain: 0 });
    expect(quenchLevels(1).hissGain).toBeGreaterThan(quenchLevels(0.4).hissGain);
    expect(quenchLevels(1).bubblesPerS).toBeGreaterThan(quenchLevels(0.4).bubblesPerS);
    expect(quenchLevels(Number.NaN)).toEqual(quenchLevels(0));
  });
});

describe('flintScrapes', () => {
  it('gives two or three scrapes that do not overlap', () => {
    const random = seeded(3);
    const counts = new Set<number>();
    for (let run = 0; run < 100; run++) {
      const scrapes = flintScrapes(random);
      counts.add(scrapes.length);
      for (let i = 1; i < scrapes.length; i++) {
        expect(scrapes[i]!.atS).toBeGreaterThan(scrapes[i - 1]!.atS + scrapes[i - 1]!.durationS);
      }
    }
    expect([...counts].sort()).toEqual([2, 3]);
  });
});

describe('createPoissonClock', () => {
  it('fires at roughly the asked rate when polled every frame', () => {
    const due = createPoissonClock(seeded(7));
    let count = 0;
    for (let frame = 0; frame < 60 * 100; frame++) if (due(frame / 60, 10)) count++;
    expect(count).toBeGreaterThan(700);
    expect(count).toBeLessThan(1200);
  });

  it('cannot burst while time stands still, and stops at rate zero', () => {
    const due = createPoissonClock(seeded(7));
    due(0, 30);
    let count = 0;
    for (let i = 0; i < 1000; i++) if (due(10, 30)) count++;
    expect(count).toBe(1);
    expect(due(100, 0)).toBe(false);
  });
});

describe('master safety', () => {
  it('limiter is transparent when quiet and never passes the ceiling', () => {
    const curve = limiterCurve();
    const at = (x: number) => curve[Math.round(((x + 1) / 2) * (curve.length - 1))]!;
    expect(at(0)).toBe(0);
    expect(at(0.5)).toBeCloseTo(0.5, 2);
    expect(at(-0.5)).toBeCloseTo(-0.5, 2);
    for (let i = 1; i < curve.length; i++) expect(curve[i]!).toBeGreaterThanOrEqual(curve[i - 1]!);
    expect(Math.max(...curve)).toBeLessThanOrEqual(CEILING);
    expect(Math.min(...curve)).toBeGreaterThanOrEqual(-CEILING);
  });

  it('brown noise loops without a jump and stays within range', () => {
    const data = new Float32Array(48000);
    fillBrown(data, seeded(11));
    expect(Math.abs(data[data.length - 1]! - data[0]!)).toBeLessThan(1e-5);
    expect(data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeCloseTo(1, 5);
  });
});
