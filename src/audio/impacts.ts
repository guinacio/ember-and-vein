/** Hammer blows and flint strikes. */
import { burst, tone, type ShotPool, type Stage } from './graph';
import { clatterTaps, flintScrapes, type MagnetVoice, type SnapVoice, type StrikeVoice } from './params';

/** Scheduling margin so that envelopes start from silence. */
const LEAD_S = 0.005;

export function playStrike(stage: Stage, pool: ShotPool, voice: StrikeVoice): void {
  pool.play((shot) => {
    const at = stage.ctx.currentTime + LEAD_S;
    // Slight detune per blow so that repeated strikes do not sound stamped out.
    const detune = 1 + (stage.random() - 0.5) * 0.012;
    for (const mode of voice.modes) {
      tone(stage, shot, { at, freqHz: mode.freqHz * detune, gain: mode.gain, decayS: mode.decayS });
    }

    const { contact, thud, clink } = voice;
    burst(stage, shot, { at, filter: 'bandpass', freqHz: contact.freqHz, q: 0.8, gain: contact.gain, decayS: contact.decayS });
    tone(stage, shot, { at, freqHz: thud.fromHz * detune, toHz: thud.toHz, gain: thud.gain, decayS: thud.decayS });
    burst(stage, shot, { at, filter: 'lowpass', freqHz: thud.cutoffHz, gain: thud.gain, decayS: thud.decayS * 0.7 });

    if (clink) {
      for (const freqHz of clink.freqsHz) {
        tone(stage, shot, { at, type: 'triangle', freqHz: freqHz * detune, gain: clink.gain, decayS: clink.decayS });
      }
    }
  });
}

export function playMagnet(stage: Stage, pool: ShotPool, voice: MagnetVoice): void {
  pool.play((shot) => {
    const at = stage.ctx.currentTime + LEAD_S;
    const { tick, clack, ring } = voice;
    burst(stage, shot, { at, filter: 'highpass', freqHz: 5000, gain: tick.gain, decayS: tick.decayS });
    tone(stage, shot, { at, type: 'triangle', freqHz: tick.freqHz, gain: tick.gain * 0.5, decayS: tick.decayS * 3 });
    tone(stage, shot, { at, freqHz: clack.freqHz, toHz: clack.freqHz * 0.7, gain: clack.gain, decayS: clack.decayS });
    for (const freqHz of ring.freqsHz) tone(stage, shot, { at, freqHz, gain: ring.gain, decayS: ring.decayS });
  });
}

export function playFlint(stage: Stage, pool: ShotPool): void {
  pool.play((shot) => {
    const start = stage.ctx.currentTime + LEAD_S;
    for (const scrape of flintScrapes(stage.random)) {
      const at = start + scrape.atS;
      burst(stage, shot, {
        at,
        filter: 'bandpass',
        freqHz: scrape.fromHz,
        toHz: scrape.toHz,
        q: 1.6,
        gain: 0.45,
        attackS: 0.003,
        decayS: scrape.durationS,
      });
      burst(stage, shot, { at, filter: 'highpass', freqHz: 6500, gain: 0.18, decayS: 0.012 });
      tone(stage, shot, { at, freqHz: scrape.toHz * 1.13, gain: 0.04, decayS: 0.03 });
    }
  });
}

/** The bar parting: a sharp crack, the body letting go, a ping from the freed end. */
export function playSnap(stage: Stage, pool: ShotPool, voice: SnapVoice): void {
  pool.play((shot) => {
    const at = stage.ctx.currentTime + LEAD_S;
    const { crack, body, ping } = voice;
    burst(stage, shot, { at, filter: 'bandpass', freqHz: crack.freqHz, q: crack.q, gain: crack.gain, decayS: crack.decayS });
    burst(stage, shot, { at, filter: 'highpass', freqHz: 6000, gain: crack.gain * 0.5, decayS: crack.decayS * 0.5 });
    tone(stage, shot, { at, freqHz: body.fromHz, toHz: body.toHz, gain: body.gain, decayS: body.decayS });
    tone(stage, shot, { at, type: 'triangle', freqHz: ping.freqHz, gain: ping.gain, decayS: ping.decayS });
  });
}

/** The offcut landing and bouncing to rest, `delayS` from now (the fall's duration). */
export function playClatter(stage: Stage, pool: ShotPool, lengthM: number, delayS: number): void {
  pool.play((shot) => {
    const start = stage.ctx.currentTime + LEAD_S + Math.max(0, delayS);
    for (const tap of clatterTaps(lengthM, stage.random)) {
      const at = start + tap.atS;
      burst(stage, shot, { at, filter: 'bandpass', freqHz: 2400, q: 0.7, gain: tap.gain * 0.5, decayS: 0.02 });
      tone(stage, shot, { at, freqHz: 150, toHz: 90, gain: tap.gain * 0.5, decayS: 0.06 });
      tone(stage, shot, { at, type: 'triangle', freqHz: tap.freqHz, gain: tap.gain * 0.22, decayS: 0.16 });
    }
  });
}
