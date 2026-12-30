/**
 * The smelter's sounds (docs/02 §8.2): the furnace's breath and its gurgle, the fires, the water, and iron that sounds like
 * gravel, then dough, then metal. Pitch, length and noise come from the state of the thing.
 */
import type { AudioStage } from '../../contracts/presentation';
import { burst, createShotPool, glide, noiseLayer, tone } from '../graph';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Scheduling margin so that envelopes start from silence. */
const LEAD_S = 0.005;

/** The furnace's breath: deeper and fuller as the shaft heats, brighter with the blast. */
export function breathOf(heat01: number, blow01: number) {
  return { gain: heat01 * (0.05 + 0.3 * clamp01(blow01)), hz: 420 - 270 * heat01 + 160 * clamp01(blow01), hiss: 0.05 * heat01 * clamp01(blow01) };
}
/** What a blow on the lump sounds like: loose grit, a dull body, and a ring that grows as the iron closes. */
export function lumpBlow(solid01: number, energy01: number, tempK: number) {
  const metal = clamp01((solid01 - 0.6) / 0.35);
  return {
    grit: { gain: 0.32 * energy01 * (1 - metal), count: Math.round(5 * (1 - metal)), hz: 1500 + 900 * (1 - solid01) },
    dough: { gain: 0.5 * (0.3 + 0.7 * energy01), hz: 95 + 50 * metal },
    // Hot iron rings little, and cooler iron more.
    ring: { gain: 0.16 * energy01 * metal * (0.35 + 0.65 * clamp01((1500 - tempK) / 500)), hz: 640 + 380 * metal, s: 0.08 + 0.35 * metal },
  };
}

export interface SmeltSound {
  /** Call every frame with the nearest furnace; all zero for silence. */
  furnace(heat01: number, blow01: number, gurgle01: number): void;
  /** Water swirled in the basket, and ore rattling in it. */
  wash(speed01: number): void;
  lump(solid01: number, energy01: number, tempK: number): void;
  /** `took`: a wet slap and then a clean ring. */
  weld(took: boolean): void;
  stone(energy01: number, dust: boolean): void;
  /** Charcoal and ore poured into the throat. */
  scoop(stony: boolean): void;
  /** Slag running out, and hissing where it lies. */
  run(stiff: boolean): void;
  /** Clay or cover splitting, a brick bursting, the breast pulled out. */
  split(size01: number): void;
  /** Clay pressed, earth thrown on. */
  pat(): void;
  hiss(): void;
}

export function createSmeltSound(stage: AudioStage): SmeltSound {
  const { ctx, random } = stage;
  const shots = createShotPool(10), grains = createShotPool(14);
  const breath = noiseLayer(stage, stage.brown, 'lowpass', 400, 0.9), air = noiseLayer(stage, stage.white, 'bandpass', 1300, 0.8);
  const water = noiseLayer(stage, stage.white, 'bandpass', 700, 0.7);
  const breathGain = glide(ctx, breath.gain.gain, 0.002), breathHz = glide(ctx, breath.filter.frequency, 6, 400), airGain = glide(ctx, air.gain.gain, 0.001);
  const waterGain = glide(ctx, water.gain.gain, 0.002), waterHz = glide(ctx, water.filter.frequency, 15, 700);
  let bubbleAt = 0;
  const now = () => ctx.currentTime + LEAD_S;

  return {
    furnace(heat01, blow01, gurgle01) {
      const { gain, hz, hiss } = breathOf(heat01, blow01);
      breathGain(gain, 0.15);
      breathHz(hz, 0.2);
      airGain(hiss, 0.08);
      if (gurgle01 <= 0 || ctx.currentTime < bubbleAt) return;
      bubbleAt = ctx.currentTime + (0.28 - 0.18 * gurgle01) * (0.6 + 0.8 * random());
      // Thick bubbles: each rises in pitch as it opens, which nothing else here does.
      const hz0 = 90 + 60 * random();
      grains.play((shot) => tone(stage, shot, { at: now(), freqHz: hz0, toHz: hz0 * 2.1, gain: 0.16 + 0.2 * gurgle01, attackS: 0.012, decayS: 0.09 }));
    },
    wash(speed01) {
      waterGain(0.16 * speed01, 0.08);
      waterHz(500 + 1500 * speed01, 0.1);
    },
    lump(solid01, energy01, tempK) {
      const { grit, dough, ring } = lumpBlow(solid01, energy01, tempK);
      shots.play((shot) => {
        const at = now();
        tone(stage, shot, { at, freqHz: dough.hz, toHz: dough.hz * 0.6, gain: dough.gain, decayS: 0.09 });
        burst(stage, shot, { at, filter: 'lowpass', freqHz: 420, gain: dough.gain * 0.7, decayS: 0.07 });
        for (let i = 0; i < grit.count; i++) burst(stage, shot, { at: at + 0.018 * i * (0.5 + random()), filter: 'bandpass', freqHz: grit.hz * (0.8 + 0.5 * random()), q: 3, gain: grit.gain / (1 + 0.5 * i), decayS: 0.018 });
        for (const mode of [1, 2.76]) tone(stage, shot, { at, freqHz: ring.hz * mode, gain: ring.gain / mode, decayS: ring.s });
      });
    },
    weld(took) {
      shots.play((shot) => {
        const at = now();
        burst(stage, shot, { at, filter: 'bandpass', freqHz: 900, toHz: 300, q: 0.8, gain: 0.45, decayS: 0.09 });
        if (took) for (const [hz, gain] of [[1040, 0.14], [2870, 0.05]] as const) tone(stage, shot, { at: at + 0.06, freqHz: hz, gain, decayS: 0.7 });
        else burst(stage, shot, { at: at + 0.05, filter: 'bandpass', freqHz: 2200, q: 2, gain: 0.2, decayS: 0.05 });
      });
    },
    stone(energy01, dust) {
      shots.play((shot) => {
        const at = now();
        burst(stage, shot, { at, filter: 'bandpass', freqHz: dust ? 1100 : 2300, q: 1.4, gain: 0.25 + 0.35 * energy01, decayS: 0.03 });
        tone(stage, shot, { at, freqHz: 210, toHz: 120, gain: 0.3 * energy01, decayS: 0.05 });
        if (!dust) for (let i = 1; i < 4; i++) burst(stage, shot, { at: at + 0.05 * i + 0.03 * random(), filter: 'bandpass', freqHz: 2600 + 900 * random(), q: 4, gain: 0.12 / i, decayS: 0.015 });
      });
    },
    scoop(stony) {
      shots.play((shot) => {
        const at = now();
        for (let i = 0; i < 6; i++) burst(stage, shot, { at: at + 0.035 * i + 0.02 * random(), filter: 'bandpass', freqHz: (stony ? 1500 : 3400) * (0.8 + 0.5 * random()), q: 3, gain: (stony ? 0.2 : 0.11) * (1 - i / 8), decayS: 0.02 });
      });
    },
    run(stiff) {
      shots.play((shot) => {
        const at = now();
        burst(stage, shot, { at, filter: 'lowpass', freqHz: stiff ? 260 : 520, gain: 0.4, attackS: 0.08, decayS: stiff ? 0.5 : 1.6 });
        burst(stage, shot, { at: at + 0.3, filter: 'highpass', freqHz: 4200, gain: 0.07, attackS: 0.2, decayS: 1.8 });
      });
    },
    split(size01) {
      shots.play((shot) => {
        const at = now();
        burst(stage, shot, { at, filter: 'bandpass', freqHz: 1700 - 900 * size01, q: 0.9, gain: 0.35 + 0.3 * size01, decayS: 0.05 });
        tone(stage, shot, { at, freqHz: 160, toHz: 60, gain: 0.4 * size01, decayS: 0.16 });
        for (let i = 0; i < 4; i++) burst(stage, shot, { at: at + 0.07 + 0.07 * i * random(), filter: 'bandpass', freqHz: 900 + 700 * random(), q: 2, gain: 0.12, decayS: 0.03 });
      });
    },
    pat() {
      shots.play((shot) => burst(stage, shot, { at: now(), filter: 'lowpass', freqHz: 380, gain: 0.35, attackS: 0.006, decayS: 0.07 }));
    },
    hiss() {
      shots.play((shot) => burst(stage, shot, { at: now(), filter: 'highpass', freqHz: 3000, toHz: 1400, gain: 0.16, attackS: 0.05, decayS: 1.6 }));
    },
  };
}
