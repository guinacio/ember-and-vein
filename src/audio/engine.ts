/** The AudioApi implementation. The context factory is a parameter so that tests can fake it. */
import type { AudioApi } from '../contracts/presentation';
import { createBenchSound } from './bench';
import { createFlareSound } from './flare';
import { createShotPool, createStage, type AudioContextLike } from './graph';
import { createHearthSound } from './hearth';
import { playClatter, playFlint, playMagnet, playSnap, playStrike } from './impacts';
import { MAGNET_MIN_GAP_S, magnetVoice, snapVoice, strikeVoice } from './params';
import { createQuenchSound } from './quench';
import { startWind } from './wind';

export const MAX_IMPACTS = 16;
export const MAX_GRAINS = 32;

/**
 * Strike v2 phase C: what the audio gives the game beyond `AudioApi` (an additive extension kept here, not in the
 * frozen contracts): the crack at the struck station on a blow, and the offcut's snap and clatter.
 */
export interface ForgeAudio extends AudioApi {
  /** `crack01`: the crack at the struck station, 0..1; a cracked bar rings dead. Absent: a sound bar. */
  strike(blow: { tempK: number; energy01: number; cold: boolean; crack01?: number }): void;
  /** A piece fell off the bar: a snap now and a clatter `fallS` later, when it lands. */
  offcut(offcut: { tempK: number; lengthM: number; fallS: number }): void;
}

export interface AudioOptions {
  createContext: () => AudioContextLike;
  /** The document, so that sound stops with a hidden tab. */
  page?: { readonly hidden: boolean; addEventListener(type: 'visibilitychange', listener: () => void): void };
  random?: () => number;
}

function buildRig(ctx: AudioContextLike, random: () => number) {
  const stage = createStage(ctx, random);
  // Separate pools, so that crackles and bubbles can never crowd out a hammer blow.
  const impacts = createShotPool(MAX_IMPACTS);
  const grains = createShotPool(MAX_GRAINS);
  startWind(stage);
  return {
    ctx,
    stage,
    impacts,
    setHearth: createHearthSound(stage, grains),
    setQuench: createQuenchSound(stage, grains),
    setFlare: createFlareSound(stage, grains),
    setBench: createBenchSound(stage, grains),
  };
}

export function createAudioWith({ createContext, page, random = Math.random }: AudioOptions): ForgeAudio {
  let rig: ReturnType<typeof buildRig> | null = null;
  let lastMagnetAt = Number.NEGATIVE_INFINITY;

  // A hidden tab keeps its audio running, while the frame loop that sets the levels has stopped.
  page?.addEventListener('visibilitychange', () => {
    if (!rig || rig.ctx.state === 'closed') return;
    void (page.hidden ? rig.ctx.suspend() : rig.ctx.resume()).catch(() => undefined);
  });

  return {
    unlock() {
      if (!rig) {
        try {
          rig = buildRig(createContext(), random);
        } catch (error) {
          // The game is playable without sound.
          console.warn('Audio unavailable', error);
          return;
        }
      }
      // Also revives a context the browser suspended after the first gesture.
      if (rig.ctx.state !== 'running' && rig.ctx.state !== 'closed') {
        void rig.ctx.resume().catch(() => undefined);
      }
    },
    flint() {
      if (rig) playFlint(rig.stage, rig.impacts);
    },
    strike({ tempK, energy01, cold, crack01 }) {
      if (rig) playStrike(rig.stage, rig.impacts, strikeVoice(tempK, energy01, cold, crack01));
    },
    offcut({ tempK, lengthM, fallS }) {
      if (!rig) return;
      playSnap(rig.stage, rig.impacts, snapVoice(tempK, lengthM));
      playClatter(rig.stage, rig.impacts, lengthM, fallS);
    },
    setHearth({ fire01, airflow01 }) {
      rig?.setHearth(fire01, airflow01);
    },
    setQuench(boil01) {
      rig?.setQuench(boil01);
    },
    setFlare(flare01) {
      rig?.setFlare(flare01);
    },
    magnet() {
      if (!rig) return;
      const now = rig.ctx.currentTime;
      if (now - lastMagnetAt < MAGNET_MIN_GAP_S) return;
      lastMagnetAt = now;
      playMagnet(rig.stage, rig.impacts, magnetVoice(random));
    },
    setBench(state) {
      rig?.setBench(state);
    },
  };
}
