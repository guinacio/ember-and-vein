/** A little highland wind, always there and barely noticed. */
import { noiseLayer, type Stage } from './graph';

const WIND_GAIN = 0.045;

export function startWind(stage: Stage): void {
  const { ctx } = stage;
  const wind = noiseLayer(stage, stage.brown, 'lowpass', 380, 0.5);
  wind.gain.gain.setTargetAtTime(WIND_GAIN, ctx.currentTime, 1.5);

  // One slow oscillator makes the gusts: brighter and louder together.
  const gust = ctx.createOscillator();
  gust.frequency.value = 0.07;
  const brightness = ctx.createGain();
  brightness.gain.value = 140;
  const swell = ctx.createGain();
  swell.gain.value = WIND_GAIN * 0.4;
  gust.connect(brightness);
  brightness.connect(wind.filter.frequency);
  gust.connect(swell);
  swell.connect(wind.gain.gain);
  gust.start();
}
