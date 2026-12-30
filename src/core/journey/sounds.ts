/** The Journey's own few sounds, made as they play: the trials, a handle being fitted, and the notes when a job is done. */
import type { AudioStage } from '../../contracts/presentation';
import type { TrialSound } from '../../game/journey/trials';

export type JourneySound = TrialSound | 'shave' | 'page' | 'done';

interface Voice {
  /** Pitches (Hz), how long they ring (s) and how loud. */
  tones?: readonly number[];
  ringsS?: number;
  gain?: number;
  /** Noise: where it is centred (Hz), how long (s), how loud. */
  noise?: readonly [hz: number, s: number, gain: number];
  /** Between one tone and the next (s). */
  apartS?: number;
}

const VOICES: Readonly<Record<JourneySound, Voice>> = {
  strike: { tones: [640, 1710], ringsS: 0.18, gain: 0.2, noise: [1800, 0.03, 0.4] },
  cut: { noise: [2600, 0.22, 0.18] },
  creak: { tones: [96, 143], ringsS: 0.45, gain: 0.14, noise: [420, 0.4, 0.08] },
  crack: { tones: [150], ringsS: 0.12, gain: 0.3, noise: [3200, 0.07, 0.7] },
  ring: { tones: [1180, 2890], ringsS: 0.9, gain: 0.1 },
  thud: { tones: [82], ringsS: 0.16, gain: 0.35, noise: [240, 0.08, 0.35] },
  shave: { noise: [1500, 0.3, 0.14] },
  page: { noise: [5200, 0.14, 0.07] },
  // A fourth and a fifth, plain, and that is all the music there is.
  done: { tones: [294, 392, 440], ringsS: 1.6, gain: 0.1, apartS: 0.42 },
};

export function play(stage: AudioStage | null, sound: JourneySound): void {
  if (!stage) return;
  const { ctx, out, white, random } = stage;
  const { tones = [], ringsS = 0.2, gain = 0.2, noise, apartS = 0 } = VOICES[sound];
  const now = ctx.currentTime + 0.005;
  const voice = (source: AudioScheduledSourceNode, through: AudioNode, at: number, lastsS: number, loud: number) => {
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(loud, at + 0.003);
    level.gain.exponentialRampToValueAtTime(loud * 1e-3, at + lastsS);
    through.connect(level).connect(out);
    source.onended = () => {
      source.disconnect();
      through.disconnect();
      level.disconnect();
    };
    source.start(at);
    source.stop(at + lastsS + 0.02);
  };
  tones.forEach((hz, i) => {
    const tone = ctx.createOscillator();
    tone.type = 'triangle';
    tone.frequency.value = hz * (1 + (random() - 0.5) * 0.02);
    voice(tone, tone, now + i * apartS, ringsS, gain / (i * (apartS ? 0 : 1) + 1));
  });
  if (!noise) return;
  const [hz, lastsS, loud] = noise;
  const source = ctx.createBufferSource();
  source.buffer = white;
  source.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = hz * (1 + (random() - 0.5) * 0.15);
  band.Q.value = 0.9;
  source.connect(band);
  voice(source, band, now, lastsS, loud);
}
