/** The workshop's sounds (docs/02 §8.2): each act of building says what it is by pitch, length and noise. And the stream, and a barrow's wheel. */
import type { AudioStage } from '../../contracts/presentation';
import { burst, createShotPool, glide, noiseLayer, tone, type BurstSpec, type ToneSpec } from '../graph';

export type WorkSound = 'stone' | 'mortar' | 'clay' | 'mallet' | 'nail' | 'saw' | 'earth' | 'wood' | 'slate' | 'axe' | 'dig' | 'pour' | 'hiss';

interface Voice {
  tones: readonly Omit<ToneSpec, 'at'>[];
  bursts: readonly (Omit<BurstSpec, 'at'> & { afterS?: number })[];
}
const knock = (freqHz: number, toHz: number, gain: number, decayS: number) => ({ freqHz, toHz, gain, decayS });
export const VOICES: Readonly<Record<WorkSound, Voice>> = {
  stone: { tones: [knock(210, 120, 0.3, 0.09)], bursts: [{ filter: 'bandpass', freqHz: 1500, q: 1.2, gain: 0.3, decayS: 0.05 }, { filter: 'lowpass', freqHz: 500, gain: 0.2, decayS: 0.16 }] },
  mortar: { tones: [], bursts: [{ filter: 'bandpass', freqHz: 900, toHz: 500, q: 0.8, gain: 0.2, attackS: 0.05, decayS: 0.28 }] },
  clay: { tones: [knock(120, 70, 0.24, 0.12)], bursts: [{ filter: 'lowpass', freqHz: 420, gain: 0.3, attackS: 0.02, decayS: 0.2 }] },
  mallet: { tones: [knock(330, 250, 0.36, 0.11), knock(720, 600, 0.12, 0.05)], bursts: [{ filter: 'bandpass', freqHz: 1100, q: 1.5, gain: 0.18, decayS: 0.025 }] },
  nail: { tones: [knock(1900, 1750, 0.12, 0.09), knock(420, 300, 0.24, 0.06)], bursts: [{ filter: 'highpass', freqHz: 3200, gain: 0.12, decayS: 0.02 }] },
  saw: { tones: [], bursts: [{ filter: 'bandpass', freqHz: 1500, toHz: 2300, q: 1.6, gain: 0.3, attackS: 0.05, decayS: 0.3 }] },
  earth: { tones: [], bursts: [{ filter: 'lowpass', freqHz: 700, toHz: 260, gain: 0.36, attackS: 0.02, decayS: 0.32 }] },
  wood: { tones: [knock(260, 200, 0.26, 0.1)], bursts: [{ filter: 'bandpass', freqHz: 700, q: 1, gain: 0.22, decayS: 0.08 }, { filter: 'bandpass', freqHz: 950, q: 1, gain: 0.14, decayS: 0.06, afterS: 0.09 }] },
  slate: { tones: [knock(980, 900, 0.1, 0.12)], bursts: [{ filter: 'bandpass', freqHz: 2600, q: 1.4, gain: 0.24, decayS: 0.07 }] },
  axe: { tones: [knock(190, 120, 0.4, 0.13)], bursts: [{ filter: 'bandpass', freqHz: 1800, q: 0.9, gain: 0.34, decayS: 0.04 }] },
  dig: { tones: [], bursts: [{ filter: 'bandpass', freqHz: 1300, toHz: 600, q: 0.7, gain: 0.26, attackS: 0.03, decayS: 0.24 }] },
  pour: { tones: [], bursts: [{ filter: 'bandpass', freqHz: 1000, toHz: 500, q: 0.6, gain: 0.32, attackS: 0.08, decayS: 0.7 }] },
  // Water that boils in a joint: thin and high, and it does not stop at once.
  hiss: { tones: [], bursts: [{ filter: 'highpass', freqHz: 4200, gain: 0.14, attackS: 0.12, decayS: 1.1 }, { filter: 'bandpass', freqHz: 6500, toHz: 5200, q: 2.5, gain: 0.12, attackS: 0.05, decayS: 0.5, afterS: 0.45 }] },
};

/** How loud the stream is from here (m to its middle), behind a wall or not. */
export const streamGain = (distanceM: number, indoors: boolean): number => (indoors ? 0.12 : 1) * 0.05 / (1 + (Math.max(0, distanceM) / 4) ** 2);

export function createWorkshopSound(stage: AudioStage) {
  const { ctx } = stage;
  const pool = createShotPool(8);
  const water = noiseLayer(stage, stage.white, 'bandpass', 1150, 0.6), wheel = noiseLayer(stage, stage.brown, 'bandpass', 260, 1.2);
  const waterGain = glide(ctx, water.gain.gain, 0.0008), wheelGain = glide(ctx, wheel.gain.gain, 0.002);
  return {
    play(sound: WorkSound) {
      const { tones, bursts } = VOICES[sound], at = ctx.currentTime + 0.005, pitch = 0.94 + 0.12 * stage.random();
      pool.play((shot) => {
        for (const spec of tones) tone(stage, shot, { ...spec, freqHz: spec.freqHz * pitch, toHz: (spec.toHz ?? spec.freqHz) * pitch, at });
        for (const { afterS = 0, ...spec } of bursts) burst(stage, shot, { ...spec, freqHz: spec.freqHz * pitch, at: at + afterS });
      });
    },
    /** Every frame. */
    around(stream: number, rolling01: number) {
      waterGain(stream, 0.3);
      wheelGain(0.16 * rolling01, 0.08);
    },
  };
}
