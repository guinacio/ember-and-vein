/** Hammer wind-up, swing timing, aim and bar rotation at the anvil. */
import { IMMERSION_FROM, STRIKE_ENERGY_J } from '../contracts/constants';
import type { HammerKind } from '../contracts/billet';

export const HAMMERING = {
  windUpS: 0.7,
  downswingS: 0.09,
  recoilS: 0.18,
} as const;

export type SwingPhase = 'ready' | 'windup' | 'down' | 'recoil';

export interface HammerState {
  phase: SwingPhase;
  /** Seconds spent in the current phase. */
  t: number;
  charge01: number;
  limit01: number;
  kind: HammerKind;
  /** Bar rotation in quarter turns. */
  quarterTurns: number;
  /** Aim, metres along the bar from the tang. */
  aimM: number;
}

export const newHammer = (barLengthM: number): HammerState => ({
  phase: 'ready',
  t: 0,
  charge01: 0,
  limit01: 1,
  kind: 'face',
  quarterTurns: 0,
  aimM: barLengthM * 0.85,
});

export function moveAim(state: HammerState, deltaM: number, barLengthM: number): HammerState {
  const min = barLengthM * IMMERSION_FROM.anvil;
  return { ...state, aimM: Math.min(barLengthM, Math.max(min, state.aimM + deltaM)) };
}

export const turnBar = (state: HammerState, direction: 1 | -1 = 1): HammerState => ({
  ...state,
  quarterTurns: state.quarterTurns + direction,
});

export const swapFace = (state: HammerState): HammerState => ({
  ...state,
  kind: state.kind === 'face' ? 'peen' : 'face',
});

export const startWindUp = (state: HammerState): HammerState =>
  state.phase === 'ready' || state.phase === 'recoil' ? { ...state, phase: 'windup', t: 0, charge01: 0 } : state;

export const release = (state: HammerState): HammerState =>
  state.phase === 'windup' ? { ...state, phase: 'down', t: 0 } : state;

/** Puts the hammer down, abandoning any swing in progress. */
export const lowerHammer = (state: HammerState): HammerState => ({ ...state, phase: 'ready', t: 0, charge01: 0 });

/** One frame of the hammer: it swings only while the bar is on the anvil, and is put down otherwise. */
export const tickHammer = (state: HammerState, dtS: number, atAnvil: boolean): ReturnType<typeof stepHammer> =>
  atAnvil ? stepHammer(state, dtS) : { state: lowerHammer(state), impact: null };

/** Advances the swing. `impact` is set on the single step where the head lands. */
export function stepHammer(state: HammerState, dtS: number): { state: HammerState; impact: { energyJ: number; energy01: number } | null } {
  const t = state.t + dtS;
  if (state.phase === 'windup') {
    return { state: { ...state, t, charge01: Math.min(state.limit01, t / HAMMERING.windUpS) }, impact: null };
  }
  if (state.phase === 'down' && t >= HAMMERING.downswingS) {
    const energy01 = state.charge01;
    const energyJ = STRIKE_ENERGY_J.light + (STRIKE_ENERGY_J.heavy - STRIKE_ENERGY_J.light) * energy01;
    return { state: { ...state, phase: 'recoil', t: 0 }, impact: { energyJ, energy01 } };
  }
  if (state.phase === 'recoil' && t >= HAMMERING.recoilS) {
    return { state: { ...state, phase: 'ready', t: 0, charge01: 0 }, impact: null };
  }
  return { state: { ...state, t }, impact: null };
}

/** Hammer angle above the work (rad), for animation. */
export function swingAngle(state: HammerState): number {
  const rest = 0.35;
  const raised = (charge: number) => rest + charge * 0.6;
  if (state.phase === 'windup') return raised(state.charge01);
  if (state.phase === 'down') return raised(state.charge01) * Math.max(0, 1 - state.t / HAMMERING.downswingS);
  if (state.phase === 'recoil') return rest * Math.min(1, state.t / HAMMERING.recoilS);
  return rest;
}
