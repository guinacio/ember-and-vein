/** Web Audio plumbing: master bus, noise, continuous layers and disposable one-shot voices. */

export type AudioContextLike = BaseAudioContext & { resume(): Promise<void>; suspend(): Promise<void> };

/** Everything a sound source needs in order to play. */
export interface Stage {
  ctx: BaseAudioContext;
  /** Input of the master bus; connect voices here. */
  out: AudioNode;
  white: AudioBuffer;
  brown: AudioBuffer;
  random: () => number;
}

/* ---------------------------------------------------------------- master -- */

export const CEILING = 0.89;
const KNEE = 0.65;

/** Transparent below the knee, rounds off above it, never exceeds the ceiling. */
export function limiterCurve(size = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const room = CEILING - KNEE;
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= KNEE ? a : KNEE + room * Math.tanh((a - KNEE) / room);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

/** bus -> compressor -> trim -> soft limiter -> destination. Returns the bus. */
function createMaster(ctx: BaseAudioContext): AudioNode {
  const bus = ctx.createGain();
  bus.gain.value = 0.9;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 8;
  compressor.ratio.value = 12;
  compressor.attack.value = 0.002;
  compressor.release.value = 0.22;

  // The compressor adds its own make-up gain; the trim takes it back out.
  const trim = ctx.createGain();
  trim.gain.value = 0.65;

  const limiter = ctx.createWaveShaper();
  limiter.curve = limiterCurve();

  bus.connect(compressor);
  compressor.connect(trim);
  trim.connect(limiter);
  limiter.connect(ctx.destination);
  return bus;
}

/* ----------------------------------------------------------------- noise -- */

export function fillWhite(data: Float32Array, random: () => number): void {
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
}

/** Brown noise, peak 1, with its drift removed so that it loops without a click. */
export function fillBrown(data: Float32Array, random: () => number): void {
  let v = 0;
  for (let i = 0; i < data.length; i++) {
    v = (v + 0.02 * (random() * 2 - 1)) / 1.02;
    data[i] = v;
  }
  const drift = data[data.length - 1]! - data[0]!;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] = data[i]! - (drift * i) / (data.length - 1);
    peak = Math.max(peak, Math.abs(data[i]!));
  }
  if (peak > 0) for (let i = 0; i < data.length; i++) data[i] = data[i]! / peak;
}

function noiseBuffer(
  ctx: BaseAudioContext,
  seconds: number,
  fill: (data: Float32Array, random: () => number) => void,
  random: () => number,
): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  fill(buffer.getChannelData(0), random);
  return buffer;
}

export function createStage(ctx: BaseAudioContext, random: () => number): Stage {
  return {
    ctx,
    out: createMaster(ctx),
    white: noiseBuffer(ctx, 2, fillWhite, random),
    brown: noiseBuffer(ctx, 4, fillBrown, random),
    random,
  };
}

/* ------------------------------------------------------------ continuous -- */

/** A looping filtered-noise layer, created once and silent until its gain is raised. */
export function noiseLayer(stage: Stage, buffer: AudioBuffer, type: BiquadFilterType, freqHz: number, q: number) {
  const { ctx } = stage;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freqHz;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(stage.out);
  source.start(0, stage.random() * buffer.duration);
  return { filter, gain };
}

/**
 * Smoothed setter for a per-frame value. Only schedules automation when the target actually moves,
 * and always schedules the final step to zero.
 */
export function glide(ctx: BaseAudioContext, param: AudioParam, epsilon: number, initial = 0) {
  let last = initial;
  return (target: number, timeConstantS: number): void => {
    const settled = Math.abs(target - last) <= epsilon && !(target === 0 && last !== 0);
    if (settled) return;
    last = target;
    param.setTargetAtTime(target, ctx.currentTime, timeConstantS);
  };
}

/* -------------------------------------------------------------- one-shots -- */

export interface Shot {
  /** Registers a node to be disconnected when the voice ends. */
  track<T extends AudioNode>(node: T): T;
  /** Starts a source that stops itself at `stopAt`; it is tracked too. */
  run(source: AudioScheduledSourceNode, startAt: number, stopAt: number, offsetS?: number): void;
}

/** Bounds the number of live one-shot voices and disconnects each one when its sources end. */
export function createShotPool(maxLive: number) {
  let live = 0;
  return {
    get live() {
      return live;
    },
    play(build: (shot: Shot) => void): boolean {
      if (live >= maxLive) return false;
      live++;
      const nodes: AudioNode[] = [];
      let pending = 0;
      const dispose = () => {
        for (const node of nodes) node.disconnect();
        live--;
      };
      build({
        track(node) {
          nodes.push(node);
          return node;
        },
        run(source, startAt, stopAt, offsetS) {
          nodes.push(source);
          pending++;
          source.onended = () => {
            source.onended = null;
            if (--pending === 0) dispose();
          };
          if (offsetS === undefined) source.start(startAt);
          else (source as AudioBufferSourceNode).start(startAt, offsetS);
          source.stop(stopAt);
        },
      });
      if (pending === 0) dispose();
      return true;
    },
  };
}

export type ShotPool = ReturnType<typeof createShotPool>;

const INAUDIBLE = 0.0005;

/** Fast attack, exponential decay. */
function envelope(param: AudioParam, at: number, peak: number, attackS: number, decayS: number): void {
  param.setValueAtTime(0, at);
  param.linearRampToValueAtTime(peak, at + attackS);
  param.exponentialRampToValueAtTime(peak * 0.001, at + attackS + decayS);
}

export interface ToneSpec {
  at: number;
  freqHz: number;
  /** Pitch to sweep towards over the decay. */
  toHz?: number;
  type?: OscillatorType;
  gain: number;
  attackS?: number;
  decayS: number;
}

/** A decaying oscillator note. */
export function tone(stage: Stage, shot: Shot, spec: ToneSpec): void {
  if (!(spec.gain > INAUDIBLE)) return;
  const { ctx } = stage;
  const { at, decayS, attackS = 0.001 } = spec;
  const end = at + attackS + decayS;
  const osc = ctx.createOscillator();
  osc.type = spec.type ?? 'sine';
  osc.frequency.setValueAtTime(spec.freqHz, at);
  if (spec.toHz !== undefined) osc.frequency.exponentialRampToValueAtTime(spec.toHz, end);
  const gain = shot.track(ctx.createGain());
  envelope(gain.gain, at, spec.gain, attackS, decayS);
  osc.connect(gain);
  gain.connect(stage.out);
  shot.run(osc, at, end + 0.02);
}

export interface BurstSpec {
  at: number;
  filter: BiquadFilterType;
  freqHz: number;
  /** Filter frequency to sweep towards over the decay. */
  toHz?: number;
  q?: number;
  gain: number;
  attackS?: number;
  decayS: number;
}

/** A decaying burst of filtered white noise. */
export function burst(stage: Stage, shot: Shot, spec: BurstSpec): void {
  if (!(spec.gain > INAUDIBLE)) return;
  const { ctx, white } = stage;
  const { at, decayS, attackS = 0.001 } = spec;
  const end = at + attackS + decayS;
  const source = ctx.createBufferSource();
  source.buffer = white;
  source.loop = true;
  const filter = shot.track(ctx.createBiquadFilter());
  filter.type = spec.filter;
  filter.frequency.setValueAtTime(spec.freqHz, at);
  if (spec.toHz !== undefined) filter.frequency.exponentialRampToValueAtTime(spec.toHz, end);
  filter.Q.value = spec.q ?? 1;
  const gain = shot.track(ctx.createGain());
  envelope(gain.gain, at, spec.gain, attackS, decayS);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(stage.out);
  shot.run(source, at, end + 0.02, stage.random() * white.duration);
}
