/** Fire rumble, crackles and the rush of the bellows. */
import { burst, glide, noiseLayer, type ShotPool, type Stage } from './graph';
import { createPoissonClock, hearthLevels } from './params';

const FIRE_SMOOTH_S = 0.25;
const AIR_SMOOTH_S = 0.07;

export function createHearthSound(stage: Stage, grains: ShotPool) {
  const { ctx, random } = stage;
  const rumble = noiseLayer(stage, stage.brown, 'lowpass', 140, 0.7);
  const roar = noiseLayer(stage, stage.brown, 'bandpass', 420, 0.8);
  const hiss = noiseLayer(stage, stage.white, 'bandpass', 900, 1.1);

  const rumbleGain = glide(ctx, rumble.gain.gain, 0.002);
  const roarGain = glide(ctx, roar.gain.gain, 0.002);
  const hissGain = glide(ctx, hiss.gain.gain, 0.002);
  const hissHz = glide(ctx, hiss.filter.frequency, 15, 900);
  const crackleDue = createPoissonClock(random);

  return (fire01: number, airflow01: number): void => {
    const levels = hearthLevels(fire01, airflow01);
    rumbleGain(levels.rumbleGain, FIRE_SMOOTH_S);
    roarGain(levels.roarGain, FIRE_SMOOTH_S);
    hissGain(levels.hissGain, AIR_SMOOTH_S);
    hissHz(levels.hissHz, AIR_SMOOTH_S);

    if (!crackleDue(ctx.currentTime, levels.cracklesPerS)) return;
    grains.play((shot) => {
      // Squared so that most crackles are small and the odd one pops.
      const size = random() ** 2;
      burst(stage, shot, {
        at: ctx.currentTime + 0.005,
        filter: 'bandpass',
        freqHz: 1200 + random() * 3800,
        q: 1.5 + random() * 2.5,
        gain: levels.crackleGain * (0.3 + 1.7 * size),
        decayS: 0.004 + 0.022 * size,
      });
    });
  };
}
