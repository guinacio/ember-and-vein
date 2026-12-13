/** Node-count and lifecycle behaviour of the audio engine, against a minimal fake context. */
import { describe, expect, it } from 'vitest';
import { createAudioWith, MAX_GRAINS, MAX_IMPACTS } from '../src/audio/engine';
import type { AudioContextLike } from '../src/audio/graph';

function finite(...values: number[]): void {
  for (const v of values) if (!Number.isFinite(v)) throw new Error(`non-finite audio value ${v}`);
}

class FakeParam {
  value = 0;
  writes = 0;
  lastTarget: number | null = null;
  setValueAtTime(v: number, t: number) {
    finite(v, t);
    this.writes++;
  }
  linearRampToValueAtTime(v: number, t: number) {
    finite(v, t);
    this.writes++;
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    finite(v, t);
    if (v <= 0) throw new RangeError('exponential ramp needs a positive target');
    this.writes++;
  }
  setTargetAtTime(v: number, t: number, tau: number) {
    finite(v, t, tau);
    this.writes++;
    this.lastTarget = v;
  }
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
  type = '';
  loop = false;
  buffer: unknown = null;
  curve: unknown = null;
  onended: (() => void) | null = null;
  stopAt: number | null = null;
  started = false;
  disconnected = false;
  connect(target: unknown) {
    return target;
  }
  disconnect() {
    this.disconnected = true;
  }
  start() {
    this.started = true;
  }
  stop(at: number) {
    finite(at);
    this.stopAt = at;
  }
}

class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  resumes = 0;
  destination = new FakeNode();
  nodes: FakeNode[] = [];
  private make = () => {
    const node = new FakeNode();
    this.nodes.push(node);
    return node;
  };
  createGain = this.make;
  createBiquadFilter = this.make;
  createOscillator = this.make;
  createBufferSource = this.make;
  createDynamicsCompressor = this.make;
  createWaveShaper = this.make;
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { duration: length / sampleRate, getChannelData: () => data };
  }
  resume() {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  /** Moves the clock on and ends the sources that are due. */
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const node of this.nodes) {
      if (node.stopAt !== null && node.stopAt <= this.currentTime) node.onended?.();
    }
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
  });
  return { ctx, audio, contexts: () => contexts };
}

const blow = { tempK: 1200, energy01: 0.8, cold: false };

describe('audio engine', () => {
  it('is a no-op before unlock', () => {
    const { audio, contexts } = setup();
    audio.flint();
    audio.strike(blow);
    audio.setHearth({ fire01: 1, airflow01: 1 });
    audio.setQuench(1);
    audio.setBench({ tool: 'saw', speed01: 1, bite01: 1, hardnessHRC: 20, wet: false });
    expect(contexts()).toBe(0);
  });

  it('unlocks once', () => {
    const { audio, ctx, contexts } = setup();
    audio.unlock();
    const count = ctx.nodes.length;
    audio.unlock();
    audio.unlock();
    expect(contexts()).toBe(1);
    expect(ctx.nodes.length).toBe(count);
    expect(ctx.resumes).toBe(1);
  });

  it('stays silent, without throwing, when there is no Web Audio', () => {
    const audio = createAudioWith({
      createContext: () => {
        throw new Error('no audio');
      },
    });
    expect(() => {
      audio.unlock();
      audio.strike(blow);
      audio.setHearth({ fire01: 1, airflow01: 1 });
    }).not.toThrow();
  });

  it('creates nothing and automates nothing while unlit and still', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    const count = ctx.nodes.length;
    const writes = () => ctx.nodes.reduce((n, node) => n + node.gain.writes + node.frequency.writes, 0);
    const before = writes();
    for (let frame = 0; frame < 600; frame++) {
      audio.setHearth({ fire01: 0, airflow01: 0 });
      audio.setQuench(0);
      audio.setBench(null);
      ctx.advance(1 / 60);
    }
    expect(ctx.nodes.length).toBe(count);
    expect(writes()).toBe(before);
  });

  it('disconnects every one-shot after it ends', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    const permanent = ctx.nodes.length;
    audio.flint();
    audio.strike(blow);
    audio.strike({ tempK: 293, energy01: 1, cold: true });
    for (let frame = 0; frame < 600; frame++) {
      audio.setHearth({ fire01: 1, airflow01: 1 });
      audio.setQuench(1);
      ctx.advance(1 / 60);
    }
    ctx.advance(10);
    const shots = ctx.nodes.slice(permanent);
    expect(shots.length).toBeGreaterThan(100);
    expect(shots.filter((n) => !n.disconnected)).toEqual([]);
    expect(shots.filter((n) => n.started && n.stopAt === null)).toEqual([]);
    expect(ctx.nodes.slice(0, permanent).some((n) => n.disconnected)).toBe(false);
  });

  it('bounds the nodes made while the clock is frozen', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    const permanent = ctx.nodes.length;
    for (let i = 0; i < 5000; i++) {
      audio.setHearth({ fire01: 1, airflow01: 1 });
      audio.setQuench(1);
    }
    expect(ctx.nodes.length).toBe(permanent);
    for (let i = 0; i < 500; i++) audio.strike(blow);
    // A voice is a handful of sources with at most two helper nodes each.
    expect(ctx.nodes.length - permanent).toBeLessThanOrEqual((MAX_IMPACTS + MAX_GRAINS) * 30);
  });

  it('fades the continuous layers back to zero', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    audio.setHearth({ fire01: 0.8, airflow01: 0.6 });
    audio.setQuench(0.9);
    const raised = ctx.nodes.filter((n) => (n.gain.lastTarget ?? 0) > 0);
    audio.setHearth({ fire01: 0, airflow01: 0 });
    audio.setQuench(0);
    // Everything raised above goes to zero; only the ambient wind (set at unlock) remains.
    expect(raised.filter((n) => n.gain.lastTarget !== 0)).toHaveLength(1);
  });

  it('shrugs off non-finite input', () => {
    const { audio } = setup();
    audio.unlock();
    expect(() => {
      audio.setHearth({ fire01: Number.NaN, airflow01: Number.POSITIVE_INFINITY });
      audio.setQuench(Number.NaN);
      audio.strike({ tempK: Number.NaN, energy01: Number.NaN, cold: true });
    }).not.toThrow();
  });
});

describe('hidden tab', () => {
  // Regression: the quench and bellows kept sounding in a hidden tab.
  it('suspends the sound while hidden and brings it back', () => {
    const ctx = new FakeContext();
    let listener = () => {};
    const page = { hidden: false, addEventListener: (_: string, next: () => void) => void (listener = next) };
    const audio = createAudioWith({ createContext: () => ctx as unknown as AudioContextLike, page });
    listener(); // before the first gesture there is nothing to suspend
    audio.unlock();
    page.hidden = true;
    listener();
    expect(ctx.state).toBe('suspended');
    page.hidden = false;
    listener();
    expect(ctx.state).toBe('running');
  });
});
