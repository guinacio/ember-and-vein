/** Red-hot steel entering the quench oil: a whumpf of ignition, a rolling roar and an oily sizzle. */
import { burst, glide, noiseLayer, tone, type ShotPool, type Stage } from './graph';
import { clamp01, createPoissonClock, FLARE_IGNITE, FLARE_REARM, FLARE_WHUMP, flareLevels } from './params';

const ATTACK_S = 0.1;
const RELEASE_S = 0.8;

export function createFlareSound(stage: Stage, grains: ShotPool) {
  const { ctx, random } = stage;
  const roar = noiseLayer(stage, stage.brown, 'lowpass', 140, 0.8);
  const sizzle = noiseLayer(stage, stage.white, 'bandpass', 1000, 0.5);
  const roarGain = glide(ctx, roar.gain.gain, 0.002);
  const sizzleGain = glide(ctx, sizzle.gain.gain, 0.002);
  const roarHz = glide(ctx, roar.filter.frequency, 2, 140);
  const sizzleHz = glide(ctx, sizzle.filter.frequency, 4, 1000);
  const bubbleDue = createPoissonClock(random);
  const crackleDue = createPoissonClock(random);
  let previous = 0;
  let armed = true;

  const whump = () =>
    grains.play((shot) => {
      const at = ctx.currentTime + 0.005;
      const w = FLARE_WHUMP;
      tone(stage, shot, { at, freqHz: w.fromHz, toHz: w.toHz, gain: w.gain, attackS: 0.03, decayS: w.decayS });
      burst(stage, shot, { at, filter: 'lowpass', freqHz: w.cutoffHz, toHz: w.cutoffHz * 0.4, gain: w.noiseGain, attackS: 0.04, decayS: w.noiseDecayS });
    });

  return (flare01: number): void => {
    const flare = clamp01(flare01);
    const smoothing = flare >= previous ? ATTACK_S : RELEASE_S;
    previous = flare;
    const levels = flareLevels(flare);
    roarGain(levels.roarGain, smoothing);
    sizzleGain(levels.sizzleGain, smoothing);
    roarHz(levels.roarHz, smoothing);
    sizzleHz(levels.sizzleHz, smoothing);

    if (flare < FLARE_REARM) armed = true;
    else if (armed && flare >= FLARE_IGNITE) {
      armed = false;
      whump();
    }

    if (bubbleDue(ctx.currentTime, levels.bubblesPerS)) {
      grains.play((shot) => {
        const freqHz = levels.bubbleHz * (0.6 + random() * 1.2);
        tone(stage, shot, {
          at: ctx.currentTime + 0.005,
          freqHz,
          toHz: freqHz * 1.4,
          gain: levels.bubbleGain * (0.5 + random()),
          attackS: 0.008,
          decayS: 0.05 + random() * 0.08,
        });
      });
    }

    if (crackleDue(ctx.currentTime, levels.cracklesPerS)) {
      grains.play((shot) => {
        burst(stage, shot, {
          at: ctx.currentTime + 0.005,
          filter: 'bandpass',
          freqHz: levels.crackleHz * (0.6 + random() * 0.9),
          q: 1.2,
          gain: levels.crackleGain * (0.5 + random()),
          decayS: 0.008 + random() * 0.02,
        });
      });
    }
  };
}
