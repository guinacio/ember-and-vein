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

/**
 * Half width of each striking face across the bar (m), for the HUD footprint: the face's 38 mm, the peen's 32 mm
 * edge as it lies across the bar. Turned along the bar the peen's footprint across is its 10 mm bite, which the HUD
 * draws from `SectionSupport.hammer.yawRad`. They match the forge's `DIES`.
 */
export const FACE_HALF_WIDTH_M: Record<HammerKind, number> = { face: 0.019, peen: 0.016 };

/**
 * Strike v2 phase B: the peen's turn about the vertical (rad), as `StrikeDie.yawRad`. Across the bar (0) it draws;
 * along it (π/2) it spreads. The face is round and keeps 0.
 */
export const PEEN_YAW_RAD = { across: 0, along: Math.PI / 2 } as const;

/** The power keys: 1, 2 and 3 hold a blow to a share of the full swing (`HammerState.limit01`). */
export type PowerKey = 1 | 2 | 3;
export const POWER_CAPS: Record<PowerKey, number> = { 1: 0.2, 2: 0.6, 3: 1 };

/** A blow's energy at a share `energy01` of the full swing (J): 15 J for a tap, 90 J for the full swing. */
export const blowEnergyJ = (energy01: number): number =>
  STRIKE_ENERGY_J.light + (STRIKE_ENERGY_J.heavy - STRIKE_ENERGY_J.light) * energy01;

/** The key whose cap is nearest `limit01`. */
export function powerKeyOf(limit01: number): PowerKey {
  let best: PowerKey = 3;
  for (const key of [1, 2, 3] as const) if (Math.abs(POWER_CAPS[key] - limit01) < Math.abs(POWER_CAPS[best] - limit01)) best = key;
  return best;
}

/** The three dies `R` cycles through, in order. */
export type HammerDie = 'face' | 'peenAcross' | 'peenAlong';

export type SwingPhase = 'ready' | 'windup' | 'down' | 'recoil';

export interface HammerState {
  phase: SwingPhase;
  /** Seconds spent in the current phase. */
  t: number;
  charge01: number;
  limit01: number;
  kind: HammerKind;
  /** Strike v2 phase B: the head's turn about the vertical (rad), `PEEN_YAW_RAD`; 0 for the face. */
  yawRad: number;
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
  yawRad: 0,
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

/**
 * The aim after `removedFromTangM` of the bar was taken off its tang end (a break that drops the tang end while the
 * tip is held): the aim is measured from the tang, so it moves by what was removed and stays on the same metal, the
 * same distance from the held end. An aim on the metal that fell goes to the new free end; `moveAim`'s clamp holds
 * it on the bar `lengthM` long (review of strike v2 C, item 2).
 */
export const rebaseAim = (state: HammerState, removedFromTangM: number, lengthM: number, grip: Readonly<Grip>): HammerState =>
  moveAim(state, -removedFromTangM, lengthM, grip);

/** Moves the aim across the bar, keeping it on the bar's width (`halfWidthM` either side of the centre line). */
export const moveAcross = (state: HammerState, deltaM: number, halfWidthM: number): HammerState =>
  ({ ...state, acrossM: Math.max(-halfWidthM, Math.min(halfWidthM, state.acrossM + deltaM)) });

/** Angles the face across the bar. */
export const tiltHammer = (state: HammerState, deltaRad: number): HammerState =>
  ({ ...state, tiltRad: Math.max(-HAMMERING.maxTiltRad, Math.min(HAMMERING.maxTiltRad, state.tiltRad + deltaRad)) });

/** Which of the three dies the hammer presents. */
export const hammerDie = (state: Readonly<Pick<HammerState, 'kind' | 'yawRad'>>): HammerDie =>
  state.kind === 'face' ? 'face' : Math.abs(Math.sin(state.yawRad)) > Math.SQRT1_2 ? 'peenAlong' : 'peenAcross';

/** R: face → peen across the bar (draws) → peen along the bar (spreads) → face (docs/16, strike v2 phase B). */
export function cycleDie(state: HammerState): HammerState {
  switch (hammerDie(state)) {
    case 'face': return { ...state, kind: 'peen', yawRad: PEEN_YAW_RAD.across };
    case 'peenAcross': return { ...state, kind: 'peen', yawRad: PEEN_YAW_RAD.along };
    case 'peenAlong': return { ...state, kind: 'face', yawRad: 0 };
  }
}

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
    const energyJ = blowEnergyJ(energy01);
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
