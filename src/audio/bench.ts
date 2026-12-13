/** Bench tools: saw and file rasp, stone and strop hiss, brace creak, grindstone rumble and grit. */
import type { BenchSound } from '../contracts/presentation';
import { burst, glide, noiseLayer, tone, type ShotPool, type Stage } from './graph';
import { benchLevels, createPoissonClock, type BenchLevels } from './params';

const ATTACK_S = 0.04;
const RELEASE_S = 0.12;
const HZ_SMOOTH_S = 0.05;
/** Partial ratios of a glassy ringing skitter. */
const RING_RATIOS = [1, 1.52, 2.1] as const;

/** A noise layer whose level is amplitude-modulated by a low-frequency oscillator. */
function amLayer(stage: Stage, buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number) {
  const { ctx } = stage;
  const layer = noiseLayer(stage, buffer, type, hz, q);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 1;
  const depth = ctx.createGain();
  depth.gain.value = 0;
  lfo.connect(depth);
  // Summed onto the level, so the output swings level * (1 +- amDepth).
  depth.connect(layer.gain.gain);
  lfo.start();
  return {
    level: glide(ctx, layer.gain.gain, 0.0015),
    depth: glide(ctx, depth.gain, 0.0015),
    lfoHz: glide(ctx, lfo.frequency, 0.3, 1),
    hz: glide(ctx, layer.filter.frequency, 15, hz),
    q: glide(ctx, layer.filter.Q, 0.05, q),
  };
}

export function createBenchSound(stage: Stage, grains: ShotPool) {
  const { ctx, random } = stage;
  const hiss = amLayer(stage, stage.white, 'bandpass', 3000, 1);
  const rumble = amLayer(stage, stage.brown, 'bandpass', 120, 0.7);
  const creak = amLayer(stage, stage.white, 'bandpass', 280, 6);
  const skitterDue = createPoissonClock(random);
  const tickDue = createPoissonClock(random);
  let previous = 0;

  const drive = (layer: ReturnType<typeof amLayer>, l: Omit<BenchLevels['hiss'], 'q'> & { q?: number }, tau: number) => {
    layer.level(l.gain, tau);
    layer.depth(l.gain * l.amDepth, tau);
    if (l.gain > 0) {
      layer.hz(l.hz, HZ_SMOOTH_S);
      layer.lfoHz(l.amHz, HZ_SMOOTH_S);
      if (l.q !== undefined) layer.q(l.q, HZ_SMOOTH_S);
    }
  };

  return (state: BenchSound | null): void => {
    const levels = benchLevels(state);
    const loudness = levels.hiss.gain + levels.rumble.gain + levels.creak.gain;
    const tau = loudness >= previous ? ATTACK_S : RELEASE_S;
    previous = loudness;
    drive(hiss, levels.hiss, tau);
    drive(rumble, levels.rumble, tau);
    drive(creak, levels.creak, tau);

    const { skitter, tick } = levels;
    if (skitterDue(ctx.currentTime, skitter?.perS ?? 0) && skitter) {
      grains.play((shot) => {
        const at = ctx.currentTime + 0.003;
        const base = skitter.hz * (0.85 + random() * 0.5);
        if (skitter.kind === 'squeal') {
          tone(stage, shot, { at, freqHz: base, toHz: base * (1.1 + random() * 0.2), gain: skitter.gain, attackS: 0.003, decayS: 0.03 + random() * 0.03 });
        } else {
          RING_RATIOS.forEach((ratio, i) =>
            tone(stage, shot, { at, freqHz: base * ratio, gain: skitter.gain / (1 + i), attackS: 0.001, decayS: 0.05 + random() * 0.04 }),
          );
        }
      });
    }
    if (tickDue(ctx.currentTime, tick.perS)) {
      grains.play((shot) => {
        burst(stage, shot, {
          at: ctx.currentTime + 0.003,
          filter: 'bandpass',
          freqHz: 2800 + random() * 1800,
          q: 2.5,
          gain: tick.gain * (0.6 + random() * 0.8),
          decayS: 0.008 + random() * 0.01,
        });
      });
    }
  };
}
