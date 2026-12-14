/**
 * Strike v2 (docs/17 §5.1): the dies a blow squeezes the bar between, and the contact patch they make.
 *
 * Phase A reads the patch for the friction hill: a thin section under a wide die resists, because the metal in the
 * middle of the patch has far to flow before it reaches a free surface (sticking friction, docs/17 §3).
 */
import type { HammerKind } from '../contracts/billet';
import { DIES, type DieProfile } from './tuning';

/** The upper die a blow with `hammer` strikes with. */
export function dieOf(hammer: HammerKind): DieProfile {
  return hammer === 'peen' ? DIES.peenAcross : DIES.face;
}

/** The contact patch's width across the bar (m): the die's, or the bar's where the bar is narrower. */
export function patchAcrossM(die: Readonly<DieProfile>, barWidthM: number): number {
  return Math.max(0, Math.min(die.acrossM, barWidthM));
}

/**
 * The friction hill: the mean die pressure over the flow stress, 1 + c / 4h, with c the shorter side of the contact
 * patch and h the section's thickness along the blow (docs/17 §3, sticking friction). Stock under the face: 1.25;
 * a 6 mm blade: 2.25; a 3 mm blade: 3.5.
 */
export function frictionHill(die: Readonly<DieProfile>, barWidthM: number, thicknessM: number): number {
  const c = Math.min(die.alongM, patchAcrossM(die, barWidthM));
  return 1 + c / (4 * Math.max(thicknessM, 1e-6));
}
