/**
 * The mine heard (docs/02 §8): short voices placed left, right, near and far, an echo as large as the space, and the few
 * sounds that go on: air in the drift, a fire, the player's own breath, and a lamp that gutters.
 */
import type { AudioStage } from '../../contracts/presentation';
import { burst, createShotPool, glide, noiseLayer, tone } from '../graph';
import { echoFor, type Voice } from './params';

export * from './params';

const LEAD_S = 0.004;
const MOST = 28;
/** The mine's short sounds against the smithy's: over the air in the drift, and under the hammer on the anvil. */
const LOUD = 1.7;

/** Where a sound comes from, for the ear: -1 left to 1 right, and metres away. */
export interface From {
  pan: number;
  awayM: number;
}
export interface MineSound {
  play(voice: Voice, from?: From): void;
  /** Once a frame. */
  set(now: { inMine: boolean; acrossM: number; draughtMps: number; fire01: number; breath01: number; gutter01: number; timeS: number }): void;
}

/** A dark tail of a second and a half: noise that dies away, duller as it goes. */
function echo({ ctx, random }: AudioStage): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      low += (random() * 2 - 1 - low) * (0.5 - 0.42 * t);
      data[i] = low * (1 - t) ** 3.2;
    }
  }
  return buffer;
}

export function createMineSound(stage: AudioStage): MineSound {
  const { ctx } = stage;
  const pool = createShotPool(MOST);
  const bus = ctx.createGain();
  bus.connect(stage.out);
  const send = ctx.createGain(), tail = ctx.createConvolver(), dull = ctx.createBiquadFilter();
  send.gain.value = 0;
  tail.buffer = echo(stage);
  dull.type = 'lowpass';
  bus.connect(send);
  send.connect(dull);
  dull.connect(tail);
  tail.connect(stage.out);
  const wet = glide(ctx, send.gain, 0.01), cutoff = glide(ctx, dull.frequency, 30);

  const into = { ...stage, out: bus };
  const air = noiseLayer(into, stage.brown, 'lowpass', 190, 0.7), fire = noiseLayer(into, stage.brown, 'bandpass', 520, 0.5);
  // The player's own breath and the lamp by their ear have no echo.
  const breath = noiseLayer(stage, stage.white, 'bandpass', 780, 0.9), gutter = noiseLayer(stage, stage.brown, 'bandpass', 330, 1.4);
  const level = {
    air: glide(ctx, air.gain.gain, 0.002), fire: glide(ctx, fire.gain.gain, 0.004), breath: glide(ctx, breath.gain.gain, 0.001),
    breathHz: glide(ctx, breath.filter.frequency, 15), gutter: glide(ctx, gutter.gain.gain, 0.002),
  };

  return {
    play({ notes, noises }, { pan, awayM } = { pan: 0, awayM: 1 }) {
      const far = LOUD / (1 + Math.max(0, awayM - 1) * 0.28);
      pool.play((shot) => {
        const place = shot.track(ctx.createStereoPanner());
        place.pan.value = Math.max(-0.85, Math.min(0.85, pan));
        place.connect(bus);
        const here = { ...into, out: place };
        const at = ctx.currentTime + LEAD_S;
        // A hair of difference each time, so that no two blows sound stamped out.
        const detune = 1 + (stage.random() - 0.5) * 0.016;
        for (const { atS, freqHz, toHz, gain, ...rest } of notes) {
          tone(here, shot, { ...rest, at: at + atS, freqHz: freqHz * detune, ...(toHz === undefined ? {} : { toHz: toHz * detune }), gain: gain * far });
        }
        for (const { atS, gain, ...rest } of noises) burst(here, shot, { ...rest, at: at + atS, gain: gain * far });
      });
    },
    set({ inMine, acrossM, draughtMps, fire01, breath01, gutter01, timeS }) {
      const space = echoFor(acrossM);
      wet(inMine ? space.wet : 0, 0.4);
      cutoff(space.cutoffHz, 0.6);
      level.air(inMine ? 0.045 + Math.min(0.12, draughtMps * 0.12) : 0, 0.8);
      level.fire(fire01 * (0.22 + 0.06 * Math.sin(timeS * 7.1) * Math.sin(timeS * 3.3)), 0.12);
      // In and out, quicker and higher the harder it goes.
      const phase = Math.sin(timeS * (1.9 + 2.6 * breath01));
      level.breath(breath01 * 0.11 * Math.max(0, Math.abs(phase) - 0.25), 0.08);
      level.breathHz(phase > 0 ? 950 : 560, 0.1);
      level.gutter(gutter01 * 0.09 * (0.5 + 0.5 * Math.sin(timeS * 17) * Math.sin(timeS * 5.3)), 0.05);
    },
  };
}
