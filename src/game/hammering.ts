/** Hammer wind-up, swing timing and aim at the anvil. The bar's roll is the hand's (hands.ts). */
import { STRIKE_ENERGY_J } from '../contracts/constants';
import type { HammerKind } from '../contracts/billet';
import type { Grip } from '../contracts/workpiece';
import { TANG_GRIP } from './grip';

export const HAMMERING = {
  windUpS: 0.7,
  downswingS: 0.09,
  recoilS: 0.18,
  /** The aim stays this far clear of the tongs' jaws (m). */
  jawClearM: 0.03,
  /** Largest angle of the hammer face across the bar (rad). */
  maxTiltRad: Math.PI / 6,
} as const;

/** Half width of each striking face across the bar (m), for the HUD footprint. M2 gives the dies real shapes. */
export const FACE_HALF_WIDTH_M: Record<HammerKind, number> = { face: 0.019, peen: 0.016 };

export type SwingPhase = 'ready' | 'windup' | 'down' | 'recoil';

export interface HammerState {
  phase: SwingPhase;
  /** Seconds spent in the current phase. */
  t: number;
  charge01: number;
  limit01: number;
  kind: HammerKind;
  /** Aim, metres along the bar from the tang. */
  aimM: number;
  /** M1: aim across the bar (m) from its centre line, + toward the smith. */
  acrossM: number;
  /** M1: angle of the face across the bar (rad); positive lowers the side toward the smith. */
  tiltRad: number;
}

export const newHammer = (barLengthM: number): HammerState => ({
  phase: 'ready',
  t: 0,
  charge01: 0,
  limit01: 1,
  kind: 'face',
  aimM: barLengthM * 0.85,
  acrossM: 0,
  tiltRad: 0,
});

/**
 * Moves the aim along the bar. It may go anywhere on the bar clear of the tongs' jaws, measured from the held
 * end, so it follows the grip; whether a blow there is supported is the contact solver's business.
 */
export function moveAim(state: HammerState, deltaM: number, barLengthM: number, grip: Readonly<Grip> = TANG_GRIP): HammerState {
  const held = Math.min(barLengthM, grip.fromEndM + HAMMERING.jawClearM);
  const [min, max] = grip.end === 'tang' ? [held, barLengthM] : [0, barLengthM - held];
  return { ...state, aimM: Math.min(max, Math.max(min, state.aimM + deltaM)) };
}

/** Moves the aim across the bar, keeping it on the bar's width (`halfWidthM` either side of the centre line). */
export const moveAcross = (state: HammerState, deltaM: number, halfWidthM: number): HammerState =>
  ({ ...state, acrossM: Math.max(-halfWidthM, Math.min(halfWidthM, state.acrossM + deltaM)) });

/** Angles the face across the bar. */
export const tiltHammer = (state: HammerState, deltaRad: number): HammerState =>
  ({ ...state, tiltRad: Math.max(-HAMMERING.maxTiltRad, Math.min(HAMMERING.maxTiltRad, state.tiltRad + deltaRad)) });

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
