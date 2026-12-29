/**
 * The charcoal clamp (docs/04 §2): wood under earth, burning for want of air. First its water leaves, then the wood turns,
 * and after that the charcoal itself goes unless the vents are closed.
 *
 * Simplified: each stage runs at its own steady pace, whatever the weather.
 */
import { TICK_H, type Clamp } from './types';

export const CLAMP = {
  /** Cordwood, a fifth of it water, and what of the dry wood stays as charcoal. */
  woodKg: 300,
  water: 0.2,
  yield: 0.25,
  dryingH: 14,
  turningH: 20,
  /** Hours of thin blue smoke before it burns away: lit at any hour of a day, it is right on the second morning. */
  blueH: 18,
  /** Charcoal lost for each hour, in blue smoke and when the cover glows (kg). */
  blueLossKg: 0.1,
  glowLossKg: 2.5,
  /** And at an open crack, growing as it widens. */
  crackLossKg: 0.12,
  /** Closed, it is cool enough to open after this. */
  coolH: 2,
} as const;

/** Hours after lighting at which the shrinking cover cracks. */
const CRACKS: readonly Pick<Clamp['cracks'][number], 'angleRad' | 'up01'>[] = [
  { angleRad: 0.5, up01: 0.55 }, { angleRad: 5.4, up01: 0.35 }, { angleRad: 1.4, up01: 0.3 }, { angleRad: 5.9, up01: 0.65 },
];
const CRACK_AT_H = [15, 20, 26, 31];

export const newClamp = (): Clamp => ({
  phase: 'laid', waterKg: CLAMP.woodKg * CLAMP.water, woodKg: CLAMP.woodKg * (1 - CLAMP.water), charKg: 0, litH: 0, doneH: 0, shutH: 0, cracks: [],
});

export function tickClamp(clamp: Clamp): void {
  if (clamp.phase === 'shut') clamp.shutH += TICK_H;
  if (clamp.phase !== 'burning') return;
  const dry = CLAMP.woodKg * (1 - CLAMP.water);
  clamp.litH += TICK_H;
  let loss = 0;
  if (clamp.waterKg > 0) clamp.waterKg = Math.max(0, clamp.waterKg - ((CLAMP.woodKg * CLAMP.water) / CLAMP.dryingH) * TICK_H);
  else if (clamp.woodKg > 0) {
    const turned = Math.min(clamp.woodKg, (dry / CLAMP.turningH) * TICK_H);
    clamp.woodKg -= turned;
    clamp.charKg += turned * CLAMP.yield;
  } else {
    clamp.doneH += TICK_H;
    loss += clamp.doneH < CLAMP.blueH ? CLAMP.blueLossKg : CLAMP.glowLossKg;
  }
  const next = CRACK_AT_H[clamp.cracks.length];
  if (next !== undefined && clamp.litH >= next) clamp.cracks.push({ ...CRACKS[clamp.cracks.length]!, open: true, ageH: 0 });
  for (const crack of clamp.cracks) {
    if (!crack.open) continue;
    crack.ageH += TICK_H;
    loss += CLAMP.crackLossKg * (1 + crack.ageH / 12);
  }
  clamp.charKg = Math.max(0, clamp.charKg - loss * TICK_H);
}

export const woodTurned = ({ woodKg }: Clamp): boolean => woodKg < CLAMP.woodKg * (1 - CLAMP.water);

/** Every vent is closed. Before any wood has turned it only goes out, a little drier, and can be lit again. */
export function closeClamp(clamp: Clamp): void {
  clamp.phase = woodTurned(clamp) ? 'shut' : 'laid';
  for (const crack of clamp.cracks) crack.open = false;
}

/** Opened: the charcoal, and wood that was only half burnt. */
export function openClamp(clamp: Clamp): { charcoalKg: number; brandsKg: number; when: 'early' | 'right' | 'late' } {
  const brandsKg = clamp.woodKg * 0.5;
  return {
    charcoalKg: clamp.charKg, brandsKg,
    when: brandsKg > 1 ? 'early' : clamp.doneH > CLAMP.blueH ? 'late' : 'right',
  };
}
