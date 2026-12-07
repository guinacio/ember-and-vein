/** Steel in the slack tub: vapour hiss, seething water and bubbles. */
import { glide, noiseLayer, tone, type ShotPool, type Stage } from './graph';
import { clamp01, createPoissonClock, quenchLevels } from './params';

const ATTACK_S = 0.03;
const RELEASE_S = 0.35;

export function createQuenchSound(stage: Stage, grains: ShotPool) {
  const { ctx, random } = stage;
  const hiss = noiseLayer(stage, stage.white, 'bandpass', 4600, 0.9);
  const seethe = noiseLayer(stage, stage.white, 'bandpass', 900, 0.7);
  const hissGain = glide(ctx, hiss.gain.gain, 0.002);
  const seetheGain = glide(ctx, seethe.gain.gain, 0.002);
  const bubbleDue = createPoissonClock(random);
  let previous = 0;

  return (boil01: number): void => {
    const boil = clamp01(boil01);
    // Quick to rise, slow to die away. Decided only when the value moves.
    const smoothing = boil >= previous ? ATTACK_S : RELEASE_S;
    previous = boil;
    const levels = quenchLevels(boil);
    hissGain(levels.hissGain, smoothing);
    seetheGain(levels.seetheGain, smoothing);

    if (!bubbleDue(ctx.currentTime, levels.bubblesPerS)) return;
    grains.play((shot) => {
      const freqHz = levels.bubbleHz * (0.6 + random() * 1.4);
      tone(stage, shot, {
        at: ctx.currentTime + 0.005,
        freqHz,
        toHz: freqHz * 1.7,
        gain: levels.bubbleGain * (0.5 + random()),
        attackS: 0.004,
        decayS: 0.025 + random() * 0.045,
      });
    });
  };
}
