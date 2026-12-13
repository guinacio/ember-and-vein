/** The AudioApi implementation. The context factory is a parameter so that tests can fake it. */
import type { AudioApi } from '../contracts/presentation';
import { createBenchSound } from './bench';
import { createShotPool, createStage, type AudioContextLike } from './graph';
import { createHearthSound } from './hearth';
import { playFlint, playStrike } from './impacts';
import { strikeVoice } from './params';
import { createQuenchSound } from './quench';
import { startWind } from './wind';

export const MAX_IMPACTS = 16;
export const MAX_GRAINS = 32;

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
    setBench: createBenchSound(stage, grains),
  };
}

export function createAudioWith({ createContext, page, random = Math.random }: AudioOptions): AudioApi {
  let rig: ReturnType<typeof buildRig> | null = null;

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
    strike({ tempK, energy01, cold }) {
      if (rig) playStrike(rig.stage, rig.impacts, strikeVoice(tempK, energy01, cold));
    },
    setHearth({ fire01, airflow01 }) {
      rig?.setHearth(fire01, airflow01);
    },
    setQuench(boil01) {
      rig?.setQuench(boil01);
    },
    setBench(state) {
      rig?.setBench(state);
    },
  };
}
