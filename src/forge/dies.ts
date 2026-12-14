/**
 * Strike v2 (docs/17 §5.1): the dies a blow squeezes the bar between, the contact patch they make, and where the
 * displaced metal goes.
 *
 * - The upper die is the hammer's face, or its peen turned across the bar (yaw 0: a short contact along it, so it
 *   draws) or along it (yaw π/2: a long contact along it, so it spreads). The face is round and ignores the yaw.
 * - The lower die is what the bar rests on. The horn bears on a narrow strip across the bar (`SUPPORT.hornAcrossM`),
 *   so a bar along the horn spreads by the same rule (playtest F7).
 * - The patch is the upper die's, cut to the bar's width and to the lower die's. Its shorter side is the `c` of the
 *   friction hill (phase A); its aspect sets the spread share (phase B).
 */
import type { HammerKind } from '../contracts/billet';
import { DIES, SPREAD, SUPPORT, type DieProfile } from './tuning';

/** Scratch for a peen turned part way (forge runs on one thread). */
const turned: DieProfile = { alongM: 0, acrossM: 0, footprintSigmaM: 0 };

/**
 * The upper die a blow with `hammer` strikes with, its peen turned `yawRad` about the vertical (0 when absent). A
 * peen between across and along blends the two by sin² of the yaw, so the patch turns continuously. The result may
 * be a shared scratch object: read it before the next call.
 */
export function dieOf(hammer: HammerKind, yawRad = 0): Readonly<DieProfile> {
  if (hammer !== 'peen') return DIES.face;
  const s = Math.sin(Number.isFinite(yawRad) ? yawRad : 0);
  const t = s * s;
  if (t < 1e-12) return DIES.peenAcross;
  if (t > 1 - 1e-12) return DIES.peenAlong;
  const a = DIES.peenAcross, b = DIES.peenAlong;
  turned.alongM = a.alongM + (b.alongM - a.alongM) * t;
  turned.acrossM = a.acrossM + (b.acrossM - a.acrossM) * t;
  turned.footprintSigmaM = a.footprintSigmaM + (b.footprintSigmaM - a.footprintSigmaM) * t;
  return turned;
}

/**
 * The contact patch's width across the bar (m): the die's, or the bar's where the bar is narrower, or the horn's
 * strip when the bar lies along the horn.
 */
export function patchAcrossM(die: Readonly<DieProfile>, barWidthM: number, onHorn = false): number {
  const across = Math.max(0, Math.min(die.acrossM, barWidthM));
  return onHorn ? Math.min(across, SUPPORT.hornAcrossM) : across;
}

/**
 * The friction hill: the mean die pressure over the flow stress, 1 + c / 4h, with c the shorter side of the contact
 * patch and h the section's thickness along the blow (docs/17 §3, sticking friction). Stock under the face: 1.25;
 * a 6 mm blade: 2.25; a 3 mm blade: 3.5.
 */
export function frictionHill(die: Readonly<DieProfile>, barWidthM: number, thicknessM: number, onHorn = false): number {
  const c = Math.min(die.alongM, patchAcrossM(die, barWidthM, onHorn));
  return 1 + c / (4 * Math.max(thicknessM, 1e-6));
}

/**
 * The share of a blow's strain that spreads the bar sideways (the rest lengthens it), from the contact patch:
 * S = clamp(0.14 + 0.36·r − 0.054·r², 0.1, 0.9) with r = min(along / across, 3.3) (`SPREAD`, docs/17 §5.1). Metal
 * flows toward the nearest free surface: a patch short along the bar draws it, one long along it spreads it.
 */
export function spreadShare(contactAlongM: number, contactAcrossM: number): number {
  const ratio = contactAcrossM > 0 ? contactAlongM / contactAcrossM : SPREAD.maxRatio;
  const r = Math.min(Number.isFinite(ratio) ? Math.max(ratio, 0) : SPREAD.maxRatio, SPREAD.maxRatio);
  const s = SPREAD.c0 + SPREAD.c1 * r + SPREAD.c2 * r * r;
  return Math.min(Math.max(s, SPREAD.min), SPREAD.max);
}

/** The spread share of `die` on a bar `barWidthM` wide across the blow, on the horn or not. */
export function dieSpread(die: Readonly<DieProfile>, barWidthM: number, onHorn = false): number {
  return spreadShare(die.alongM, patchAcrossM(die, barWidthM, onHorn));
}
