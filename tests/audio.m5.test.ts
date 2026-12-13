/** M5 sounds: oil flare and magnet snap. */
import { describe, expect, it } from 'vitest';
import { createAudioWith } from '../src/audio/engine';
import type { AudioContextLike } from '../src/audio/graph';
import { flareLevels, magnetVoice } from '../src/audio/params';

class FakeParam {
  writes = 0;
  lastTarget: number | null = null;
  setValueAtTime() {
    this.writes++;
  }
  linearRampToValueAtTime() {
    this.writes++;
  }
  exponentialRampToValueAtTime() {
    this.writes++;
  }
  setTargetAtTime(v: number) {
    this.writes++;
    this.lastTarget = v;
  }
  value = 0;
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
  stopAt: number | null = null;
  connect(t: unknown) {
    return t;
  }
  disconnect() {}
  start() {}
  stop(at: number) {
    this.stopAt = at;
  }
}

class FakeContext {
  currentTime = 0;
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

function setup() {
  const ctx = new FakeContext();
  let contexts = 0;
  const audio = createAudioWith({
    createContext: () => {
      contexts++;
      return ctx as unknown as AudioContextLike;
    },
    random: () => 0.5,
  });
  return { ctx, audio, contexts: () => contexts };
}

describe('flare and magnet before unlock', () => {
  it('are no-ops', () => {
    const { audio, contexts } = setup();
    expect(() => {
      audio.setFlare(1);
      audio.magnet();
    }).not.toThrow();
    expect(contexts()).toBe(0);
  });
});

describe('setFlare', () => {
  it('raises the flare gain, then smooths back to silence', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    const ambient = new Set(ctx.nodes.filter((n) => (n.gain.lastTarget ?? 0) > 0)); // the wind
    audio.setFlare(1);
    const raised = ctx.nodes.filter((n) => (n.gain.lastTarget ?? 0) > 0 && !ambient.has(n));
    expect(raised.length).toBeGreaterThanOrEqual(2);
    audio.setFlare(0);
    expect(raised.filter((n) => n.gain.lastTarget !== 0)).toHaveLength(0);
  });

  it('allocates nothing per frame once settled, and survives non-finite input', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    audio.setFlare(0);
    const count = ctx.nodes.length;
    for (let i = 0; i < 300; i++) audio.setFlare(0);
    expect(ctx.nodes.length).toBe(count);
    expect(() => audio.setFlare(Number.NaN)).not.toThrow();
  });

  it('plays a single whumpf per ignition', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    audio.setFlare(0);
    const base = ctx.nodes.length;
    audio.setFlare(1);
    const first = ctx.nodes.length;
    expect(first).toBeGreaterThan(base);
    audio.setFlare(1);
    expect(ctx.nodes.length).toBe(first);
  });
});

describe('flareLevels', () => {
  const keys = ['roarGain', 'roarHz', 'sizzleGain', 'sizzleHz', 'bubbleHz'] as const;

  it('is monotonic in the flare and bounded', () => {
    let prev = flareLevels(0);
    for (let i = 1; i <= 100; i++) {
      const next = flareLevels(i / 100);
      for (const k of keys) expect(next[k]).toBeGreaterThanOrEqual(prev[k]);
      expect(next.bubblesPerS).toBeGreaterThanOrEqual(i === 1 ? 0 : prev.bubblesPerS);
      prev = next;
    }
    const top = flareLevels(1);
    expect(top.roarGain).toBeLessThanOrEqual(0.35);
    expect(top.sizzleGain).toBeLessThanOrEqual(0.15);
    expect(top.sizzleHz).toBeLessThan(2500);
    expect(top.bubblesPerS).toBeLessThanOrEqual(20);
  });

  it('is silent at zero and clamps out-of-range input', () => {
    const zero = flareLevels(0);
    expect(zero.roarGain).toBe(0);
    expect(zero.sizzleGain).toBe(0);
    expect(zero.bubblesPerS).toBe(0);
    expect(flareLevels(5)).toEqual(flareLevels(1));
    expect(flareLevels(-1)).toEqual(zero);
    expect(flareLevels(Number.NaN)).toEqual(zero);
  });
});

describe('magnet', () => {
  it('creates a voice, and a second call within 120 ms does not', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    const base = ctx.nodes.length;
    audio.magnet();
    const one = ctx.nodes.length;
    expect(one).toBeGreaterThan(base);
    ctx.currentTime += 0.1;
    audio.magnet();
    expect(ctx.nodes.length).toBe(one);
    ctx.currentTime += 0.05;
    audio.magnet();
    expect(ctx.nodes.length).toBeGreaterThan(one);
  });

  it('varies in pitch with the injected random, deterministically', () => {
    const low = magnetVoice(() => 0);
    const high = magnetVoice(() => 1);
    expect(high.tick.freqHz).toBeGreaterThan(low.tick.freqHz);
    expect(magnetVoice(() => 0.3)).toEqual(magnetVoice(() => 0.3));
    expect(high.ring.decayS).toBeLessThanOrEqual(0.3);
  });
});
