/** Strike v2 phase C: a cracked bar rings dead; the break snaps and clatters. */
import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { createAudioWith } from '../src/audio/engine';
import type { AudioContextLike } from '../src/audio/graph';
import {
  clatterTaps, CLATTER_SPAN_S, DEAD_RING_FLOOR, offcutRingHz, ringDecayScale, snapVoice, strikeVoice,
} from '../src/audio/params';

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('ringDecayScale', () => {
  it('is exactly 1 at crack 0, so a sound bar rings as it always did', () => {
    expect(ringDecayScale(0)).toBe(1);
  });

  it('follows 1 − crack, down to a floor', () => {
    expect(ringDecayScale(0.3)).toBeCloseTo(0.7, 9);
    expect(ringDecayScale(0.5)).toBeCloseTo(0.5, 9);
    expect(ringDecayScale(0.9)).toBeCloseTo(0.1, 9);
    expect(ringDecayScale(1)).toBe(DEAD_RING_FLOOR);
    expect(ringDecayScale(2)).toBe(DEAD_RING_FLOOR);
  });

  it('survives bad input', () => {
    expect(ringDecayScale(NaN)).toBe(1);
    expect(ringDecayScale(-1)).toBe(1);
  });
});

describe('strikeVoice with a crack', () => {
  it('is the same voice at crack 0 as without the argument, at any heat', () => {
    for (const k of [TEMP_K.ambient, 900, TEMP_K.orange, TEMP_K.white]) {
      for (const cold of [false, true]) {
        expect(strikeVoice(k, 0.6, cold, 0)).toEqual(strikeVoice(k, 0.6, cold));
      }
    }
  });

  it('shortens the ring of every mode in proportion to 1 − crack, and changes nothing else', () => {
    const sound = strikeVoice(TEMP_K.ambient, 0.6, false);
    const cracked = strikeVoice(TEMP_K.ambient, 0.6, false, 0.6);
    cracked.modes.forEach((mode, i) => {
      expect(mode.decayS).toBeCloseTo(sound.modes[i]!.decayS * 0.4, 9);
      expect(mode.freqHz).toBe(sound.modes[i]!.freqHz);
      expect(mode.gain).toBe(sound.modes[i]!.gain);
    });
    expect(cracked.contact).toEqual(sound.contact);
    expect(cracked.thud).toEqual(sound.thud);
  });

  it('rings shorter and shorter as the crack grows', () => {
    const decays = [0, 0.2, 0.4, 0.7, 0.95].map((c) => strikeVoice(TEMP_K.ambient, 0.6, false, c).modes[0]!.decayS);
    for (let i = 1; i < decays.length; i++) expect(decays[i]!).toBeLessThan(decays[i - 1]!);
    expect(decays[4]!).toBeLessThan(0.1);
  });
});

describe('the snap and the clatter', () => {
  it('a shorter piece rings higher', () => {
    expect(offcutRingHz(0.03)).toBeGreaterThan(offcutRingHz(0.1));
    expect(offcutRingHz(0.1)).toBeGreaterThan(offcutRingHz(0.25));
    expect(Number.isFinite(offcutRingHz(NaN))).toBe(true);
  });

  it('the snap is sharper on cold steel and duller on hot', () => {
    const cold = snapVoice(TEMP_K.ambient, 0.1);
    const hot = snapVoice(TEMP_K.orange, 0.1);
    expect(cold.crack.freqHz).toBeGreaterThan(hot.crack.freqHz);
    expect(cold.crack.decayS).toBeLessThan(hot.crack.decayS);
    expect(cold.ping.decayS).toBeGreaterThan(hot.ping.decayS);
  });

  it('the clatter is a hard first tap and smaller ones, closer and closer, within its span', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const taps = clatterTaps(0.08, seeded(seed));
      expect(taps.length).toBeGreaterThanOrEqual(3);
      expect(taps[0]!.atS).toBe(0);
      for (let i = 1; i < taps.length; i++) {
        expect(taps[i]!.gain).toBeLessThan(taps[i - 1]!.gain);
        expect(taps[i]!.atS).toBeGreaterThan(taps[i - 1]!.atS);
        if (i > 1) expect(taps[i]!.atS - taps[i - 1]!.atS).toBeLessThan(taps[i - 1]!.atS - taps[i - 2]!.atS);
      }
      expect(taps[taps.length - 1]!.atS).toBeLessThan(CLATTER_SPAN_S);
    }
  });
});

/* A fake Web Audio context, as in the other engine tests, that records when each source starts. */
class FakeParam {
  value = 0;
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
  setTargetAtTime() {}
}
class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  connect(t: unknown) {
    return t;
  }
  disconnect() {}
  start(at: number) {
    this.startedAt = at;
  }
  stop() {}
}
class FakeContext {
  currentTime = 10;
  sampleRate = 8000;
  state = 'running';
  destination = new FakeNode();
  nodes: FakeNode[] = [];
  private make = () => {
    const n = new FakeNode();
    this.nodes.push(n);
    return n;
  };
  createGain = this.make;
  createBiquadFilter = this.make;
  createOscillator = this.make;
  createBufferSource = this.make;
  createDynamicsCompressor = this.make;
  createWaveShaper = this.make;
  createBuffer(_c: number, length: number, sr: number) {
    return { duration: length / sr, getChannelData: () => new Float32Array(length) };
  }
  resume() {
    return Promise.resolve();
  }
  suspend() {
    return Promise.resolve();
  }
}

describe('the audio engine', () => {
  const setup = () => {
    const ctx = new FakeContext();
    const audio = createAudioWith({ createContext: () => ctx as unknown as AudioContextLike, random: () => 0.5 });
    return { ctx, audio };
  };
  const started = (ctx: FakeContext) => ctx.nodes.filter((n) => n.startedAt !== null).map((n) => n.startedAt!);

  it('offcut and a cracked strike are no-ops before unlock', () => {
    const { audio, ctx } = setup();
    expect(() => {
      audio.offcut({ tempK: 1300, lengthM: 0.08, fallS: 0.4 });
      audio.strike({ tempK: 1300, energy01: 0.5, cold: false, crack01: 0.5 });
    }).not.toThrow();
    expect(ctx.nodes).toHaveLength(0);
  });

  it('a strike without a crack makes the same sound as with crack01 0', () => {
    const a = setup();
    a.audio.unlock();
    const baseA = started(a.ctx).length;
    a.audio.strike({ tempK: TEMP_K.ambient, energy01: 0.5, cold: false });
    const b = setup();
    b.audio.unlock();
    const baseB = started(b.ctx).length;
    b.audio.strike({ tempK: TEMP_K.ambient, energy01: 0.5, cold: false, crack01: 0 });
    expect(started(b.ctx).slice(baseB)).toEqual(started(a.ctx).slice(baseA));
  });

  it('offcut snaps now and clatters when it lands', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    const before = started(ctx).length;
    audio.offcut({ tempK: 1300, lengthM: 0.08, fallS: 0.4 });
    const starts = started(ctx).slice(before);
    expect(starts.length).toBeGreaterThan(6);
    const now = ctx.currentTime;
    const snaps = starts.filter((t) => t < now + 0.1);
    const clatter = starts.filter((t) => t >= now + 0.1);
    expect(snaps.length).toBeGreaterThan(0);
    expect(clatter.length).toBeGreaterThan(0);
    expect(Math.min(...clatter)).toBeGreaterThanOrEqual(now + 0.4);
    expect(Math.max(...clatter)).toBeLessThan(now + 0.4 + CLATTER_SPAN_S + 0.05);
  });
});
