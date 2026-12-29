/**
 * One stroke of a tool as it is seen: drawn back as the rules say, down in a moment, still for as long as it bites, and
 * back. The blow is seen to land when the rock says it landed, so the hand, the eye and the ear agree.
 */
/** The way down (s): shorter than it takes most answers to come back from the rock. */
const FALL_S = 0.075;
const STAY_S = 0.07;
const BACK_S = 0.26;
/** With no word from the rock by then, the tool comes back. */
const GIVE_UP_S = 0.45;

export interface Swing {
  phase: 'rest' | 'fall' | 'stay' | 'back';
  /** Seconds in this phase. */
  s: number;
  /** 0 at rest, 1 fully drawn back. */
  lift: number;
  /** 0 in the hands, 1 on the rock. */
  reach: number;
  /** It sprang back off the rock instead of biting. */
  bounced: boolean;
}

export const newSwing = (): Swing => ({ phase: 'rest', s: 0, lift: 0, reach: 0, bounced: false });

export function letFall(swing: Swing): void {
  if (swing.phase === 'fall') return;
  Object.assign(swing, { phase: 'fall', s: 0, reach: 0, bounced: false });
}

/** The rock has answered: the edge is on it now, wherever it was drawn a moment ago. */
export function land(swing: Swing, bounced: boolean): void {
  Object.assign(swing, { phase: 'stay', s: 0, reach: 1, lift: 0, bounced });
}

export function stepSwing(swing: Swing, dtS: number, windup01: number): void {
  swing.s += dtS;
  switch (swing.phase) {
    case 'rest':
      swing.lift = windup01;
      break;
    case 'fall':
      swing.reach = Math.min(1, swing.s / FALL_S) ** 2;
      if (swing.s > GIVE_UP_S) Object.assign(swing, { phase: 'back', s: 0, lift: 0 });
      break;
    case 'stay':
      if (swing.s >= (swing.bounced ? 0.015 : STAY_S)) Object.assign(swing, { phase: 'back', s: 0 });
      break;
    case 'back': {
      const t = Math.min(1, swing.s / (swing.bounced ? BACK_S * 0.6 : BACK_S));
      swing.reach = 1 - t * t * (3 - 2 * t);
      // A tool that bounced is thrown up by the rock.
      swing.lift = Math.max(windup01, swing.bounced ? 0.45 * Math.sin(Math.PI * t) : 0);
      if (t >= 1) Object.assign(swing, { phase: 'rest', s: 0, reach: 0 });
      break;
    }
  }
}
