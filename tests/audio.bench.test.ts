import { describe, expect, it } from 'vitest';
import { BENCH_MAX_SHOTS_PER_S, benchLevels } from '../src/audio/params';

type Tool = 'saw' | 'file' | 'stone' | 'strop' | 'drill' | 'grind';
const TOOLS: Tool[] = ['saw', 'file', 'stone', 'strop', 'drill', 'grind'];
const st = (tool: Tool, speed01: number, bite01: number, hardnessHRC = 20, wet = false) => ({ tool, speed01, bite01, hardnessHRC, wet });
const total = (l: ReturnType<typeof benchLevels>) => l.hiss.gain + l.rumble.gain + l.creak.gain + l.tick.perS;

describe('benchLevels', () => {
  it('is silent for null and for zero speed', () => {
    expect(total(benchLevels(null))).toBe(0);
    expect(benchLevels(null).skitter).toBeNull();
    for (const tool of TOOLS) {
      const l = benchLevels(st(tool, 0, 1));
      expect(total(l)).toBe(0);
      expect(l.skitter).toBeNull();
    }
  });

  it('every tool makes sound when moving', () => {
    for (const tool of TOOLS) expect(total(benchLevels(st(tool, 0.8, 0.8)))).toBeGreaterThan(0);
  });

  it('keeps levels bounded and finite, even for garbage input', () => {
    for (const tool of TOOLS) {
      for (const [s, b] of [[1, 1], [5, -3], [NaN, NaN], [0.5, 0]] as const) {
        const l = benchLevels(st(tool, s, b, NaN));
        const sum = l.hiss.gain + l.rumble.gain + l.creak.gain;
        expect(Number.isFinite(sum)).toBe(true);
        expect(sum).toBeLessThan(0.4);
        expect(l.tick.perS).toBeLessThanOrEqual(BENCH_MAX_SHOTS_PER_S);
        if (l.skitter) expect(l.skitter.perS).toBeLessThanOrEqual(BENCH_MAX_SHOTS_PER_S);
      }
    }
  });

  it('saw tooth rate rises with speed and bite is louder than skating', () => {
    expect(benchLevels(st('saw', 1, 1)).hiss.amHz).toBeGreaterThan(benchLevels(st('saw', 0.3, 1)).hiss.amHz);
    expect(benchLevels(st('saw', 0.8, 1)).hiss.gain).toBeGreaterThan(benchLevels(st('saw', 0.8, 0)).hiss.gain);
  });

  it('a skating saw squeals, a biting one does not', () => {
    expect(benchLevels(st('saw', 0.8, 0)).skitter?.kind).toBe('squeal');
    expect(benchLevels(st('saw', 0.8, 0.8)).skitter).toBeNull();
  });

  it('a file rings only when skating on hard steel', () => {
    expect(benchLevels(st('file', 0.8, 0, 60)).skitter?.kind).toBe('ring');
    expect(benchLevels(st('file', 0.8, 0, 30)).skitter).toBeNull();
    expect(benchLevels(st('file', 0.8, 0.8, 60)).skitter).toBeNull();
  });

  it('a file is coarser and lower than a saw', () => {
    expect(benchLevels(st('file', 0.8, 0.8)).hiss.hz).toBeLessThan(benchLevels(st('saw', 0.8, 0.8)).hiss.hz);
  });

  it('wet grinding has less high-frequency grit than dry', () => {
    const dry = benchLevels(st('grind', 0.8, 0.8, 20, false));
    const wet = benchLevels(st('grind', 0.8, 0.8, 20, true));
    expect(wet.hiss.gain).toBeLessThan(dry.hiss.gain);
    expect(wet.hiss.hz).toBeLessThan(dry.hiss.hz);
  });

  it('grind rumble scales with speed, grit with bite', () => {
    expect(benchLevels(st('grind', 1, 0.5)).rumble.gain).toBeGreaterThan(benchLevels(st('grind', 0.4, 0.5)).rumble.gain);
    expect(benchLevels(st('grind', 0.8, 0)).hiss.gain).toBe(0);
  });

  it('drill ticks only when biting', () => {
    expect(benchLevels(st('drill', 0.8, 0)).tick.perS).toBe(0);
    expect(benchLevels(st('drill', 0.8, 1)).tick.perS).toBeGreaterThan(0);
    expect(benchLevels(st('drill', 0.8, 0)).creak.gain).toBeGreaterThan(0);
  });

  it('stone and strop are quiet', () => {
    expect(benchLevels(st('stone', 1, 1)).hiss.gain).toBeLessThan(0.1);
    expect(benchLevels(st('strop', 1, 1)).hiss.gain).toBeLessThan(0.1);
  });
});
