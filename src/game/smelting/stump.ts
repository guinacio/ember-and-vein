/** The hands at the stump (docs/04 §5): where along the lump the hammer comes down. Wind-up and swing are the anvil's. */
import { lowerHammer, newHammer, release, startWindUp, stepHammer, type HammerState } from '../hammering';

export interface WorkIntent {
  dtS: number;
  /** The left button went down, or is up. */
  strike: boolean;
  held: boolean;
  /** Along the work, in parts; positive to the right. */
  shift: number;
}
export interface WorkHands {
  hammer: HammerState;
  /** Which part of the work it hits, from the right: 0..zones-1. */
  zone: number;
  /** A finger's worth of the wheel not yet a whole part. */
  carry: number;
}
export const startWork = (zones: number): WorkHands => ({ hammer: newHammer(1), zone: (zones - 1) / 2, carry: 0 });
export const dropWork = (hands: WorkHands): WorkHands => ({ ...hands, hammer: lowerHammer(hands.hammer) });

export function stepWork(hands: WorkHands, { dtS, strike, held, shift }: WorkIntent, zones: number): { hands: WorkHands; blow01: number | null } {
  let hammer = strike ? startWindUp(hands.hammer) : hands.hammer;
  if (!held) hammer = release(hammer);
  const { state, impact } = stepHammer(hammer, dtS);
  const moved = hands.carry + shift, whole = Math.trunc(moved);
  return {
    hands: { hammer: state, zone: Math.min(zones - 1, Math.max(0, hands.zone - whole)), carry: moved - whole },
    blow01: impact?.energy01 ?? null,
  };
}
