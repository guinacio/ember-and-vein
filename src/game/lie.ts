/**
 * Which face of the bar is up (round 3): flat, wider across than tall, or on edge, taller than wide. A bar near
 * square in section, as the stock is, has neither. Pure, from the section's own outline.
 */
import type { BilletShape } from '../contracts/billet';
import type { Grip } from '../contracts/workpiece';
import { newRolledSection, rollStation } from './contact';

const QUARTER = Math.PI / 2;

/** A section this many times wider than it is tall in the tongs lies flat; this many times taller, on edge. */
export const OBLONG = 1.3;

export type Lie = 'flat' | 'edge';

const rolled = newRolledSection();

/**
 * How station `i` lies at the quarter turn nearest `rollRad`, or null when it is not clearly oblong. Pass the roll
 * the hand asks for: Q and X square to that quarter, and the answer holds while the shown roll is still easing.
 */
export function lieOf(shape: Readonly<BilletShape>, grip: Readonly<Grip>, i: number, rollRad: number): Lie | null {
  rollStation(shape, i, Math.round(rollRad / QUARTER) * QUARTER, grip, rolled);
  const across = rolled.maxLat - rolled.minLat;
  const tall = rolled.maxV - rolled.minV;
  if (across >= OBLONG * tall) return 'flat';
  if (tall >= OBLONG * across) return 'edge';
  return null;
}
