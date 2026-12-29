/**
 * The lump on the stump (docs/04 §5): a sponge of iron and slag beaten into a block, drawn out, folded and welded, and
 * parted into bars. Pure rules: the lump is an item, so whoever strikes it keeps it, and there is no second copy.
 *
 * Simplified: it has a solidity, a length and a seam, not the bar's full shape.
 */
import type { BloomItem, Composition } from '../contracts/item';
import { AMBIENT_K, clamp01, ramp } from './types';

export const LUMP = {
  /** Slag runs above this, and stiffens below (K). */
  slagRunsK: 1420,
  /** Faces weld from here on: nothing holds at the first, all of it at the second (K). */
  weldFromK: 1420,
  weldK: 1480,
  /** It throws sparks and burns (K). */
  burnsK: 1600,
  /** Cold for drawing, cutting and folding (K). */
  worksK: 1150,
  /** Solid enough to be a block. */
  block01: 0.9,
  zones: 5,
  sandKg: 0.2,
  /** The bar the anvil takes: 300 × 24 × 24 mm. */
  barM: 0.3,
  thickM: 0.024,
  ironKgM3: 7850,
  /** Shorter than this it is scrap (docs/04 §8.5). */
  shortestM: 0.1,
} as const;

/** Why a fold springs open: the worst of what each part of the seam was struck under. */
export type WeldFault = 'dirty' | 'cold' | 'burnt' | 'light' | 'inward';
export interface LumpDetail {
  /** Quarter turns: the side that is up, and blows in a row on it. */
  side: number;
  run: number;
  /** Beaten out ready to be cut: 0 a block, 1 a long flat. */
  drawn01: number;
  /** Folded and not yet welded: how well each part of the seam holds, from one end to the other, and what held it back most. */
  seam: { held: number[]; sand: boolean; worst: { by: number; fault: WeldFault }[] } | null;
  /** The worst fault left inside, 0 sound, 1 falls apart. */
  flaw01: number;
}
export type Lump = Pick<BloomItem, 'massKg' | 'iron' | 'origin' | 'solid01' | 'tempK'> & { detail: LumpDetail };
export const freshDetail = (): LumpDetail => ({ side: 0, run: 0, drawn01: 0, seam: null, flaw01: 0 });
/** The lump in an item, whether or not it was ever struck. */
export const lumpOf = ({ massKg, iron, origin, solid01, tempK, detail }: Readonly<BloomItem>): Lump =>
  ({ massKg, iron, origin, solid01, tempK, detail: (detail as LumpDetail | undefined) ?? freshDetail() });

/** Loses heat by its glow, so that any way of cutting up the time ends the same. A crust of slag slows it. */
export function cooledK(tempK: number, seconds: number, massKg: number): number {
  if (tempK <= AMBIENT_K || seconds <= 0) return tempK;
  const k = 2.57e-13 * Math.cbrt(7 / massKg);
  return Math.max(AMBIENT_K, Math.pow(Math.pow(tempK, -3) + 3 * k * seconds, -1 / 3));
}

/** Seconds in the coals. The surface scales, and above the burning heat it goes fast. */
export function heatLump(lump: Lump, bedK: number, seconds: number, rawAir: number): Lump {
  const tempK = lump.tempK + (bedK - lump.tempK) * (1 - Math.exp((-seconds / 24) * Math.cbrt(7 / lump.massKg)));
  const lost = 1 - Math.exp(-seconds * (0.0003 * rawAir * ramp(tempK, 1100, 1500) + 0.012 * ramp(tempK, LUMP.burnsK, LUMP.burnsK + 80)));
  return { ...lose(lump, lost, 0), tempK };
}

/** Without these shares of its metal and of its slag. */
function lose(lump: Lump, metal: number, slag: number): Lump {
  const slagKg = (lump.iron.slag / 100) * lump.massKg, metalKg = lump.massKg - slagKg;
  const massKg = metalKg * (1 - metal) + slagKg * (1 - slag);
  const of = (pct: number) => (pct * lump.massKg * (1 - metal)) / massKg;
  return { ...lump, massKg, iron: { c: of(lump.iron.c), s: of(lump.iron.s), p: of(lump.iron.p), slag: (100 * slagKg * (1 - slag)) / massKg } };
}

export interface LumpBlow {
  /** Share of a full swing. */
  energy01: number;
  /** Which part along it, 0..zones-1. */
  zone: number;
}
export interface LumpBlowResult {
  lump: Lump;
  /** Slag that ran out, and iron that came off as scale and crumbs (kg). */
  slagKg: number;
  scaleKg: number;
  /** A piece knocked off, with its make-up. */
  knocked: { massKg: number; iron: Composition } | null;
  /** The seam closed or fell open with this blow, and why. */
  weld: 'took' | 'opened' | null;
  fault: WeldFault | null;
}

/** The hardest blow a sponge takes whole, as a share of a full swing. Loose or cold, it takes little. */
export const bears01 = ({ solid01, tempK }: Pick<Lump, 'solid01' | 'tempK'>): number =>
  (0.32 + 1.1 * ramp(solid01, 0.55, LUMP.block01)) * (0.6 + 0.4 * ramp(tempK, 1330, 1430));

export function strikeLump(before: Lump, { energy01, zone }: LumpBlow): LumpBlowResult {
  const run = before.detail.run + 1;
  const lump: Lump = { ...before, detail: { ...before.detail, run } };
  const runs = ramp(lump.tempK, LUMP.slagRunsK - 70, LUMP.slagRunsK + 10);
  const result = (after: Lump, more: Partial<LumpBlowResult> = {}): LumpBlowResult => {
    const slagKg = Math.max(0, (before.iron.slag * before.massKg - after.iron.slag * after.massKg) / 100 - (more.knocked ? (more.knocked.massKg * more.knocked.iron.slag) / 100 : 0));
    return { lump: after, slagKg, scaleKg: before.massKg - after.massKg - slagKg - (more.knocked?.massKg ?? 0), knocked: null, weld: null, fault: null, ...more };
  };
  if (lump.detail.seam) return weldBlow(lump, energy01, zone, result);
  const flaw = (by: number) => ({ ...lump.detail, flaw01: clamp01(lump.detail.flaw01 + by) });
  // Only hot iron scales. Cold, it sheds a few crumbs.
  const scales = 0.15 + 0.85 * ramp(lump.tempK, 800, 1200);

  if (lump.solid01 < LUMP.block01) {
    const over = energy01 - bears01(lump);
    if (over > 0) {
      const massKg = lump.massKg * Math.min(0.35, 0.1 + 0.4 * over);
      return result({ ...lump, massKg: lump.massKg - massKg, solid01: Math.max(0.3, lump.solid01 - 0.03), detail: flaw(0.05) }, { knocked: { massKg, iron: lump.iron } });
    }
    // The same side again and again only flattens it. Cooler, it closes over its slag and cracks. Cold, it only cracks.
    const closes = (0.06 + 0.075 * energy01) * (0.25 + 0.75 * runs) * ramp(lump.tempK, LUMP.worksK, LUMP.worksK + 80) / (1 + 0.6 * Math.max(0, run - 4));
    const solid01 = lump.solid01 + closes * (1.02 - lump.solid01);
    const out = 1 - Math.pow((1.02 - solid01) / (1.02 - lump.solid01), 1.1 * runs);
    return result({ ...lose(lump, 0.014 * scales, out), solid01, detail: flaw(0.02 * (1 - runs)) });
  }
  const gives = ramp(lump.tempK, LUMP.worksK - 80, LUMP.worksK + 80);
  const drawn01 = clamp01(lump.detail.drawn01 + (0.05 + 0.1 * energy01) * gives);
  return result({ ...lose(lump, 0.004 * scales, 0), detail: { ...(gives < 0.3 && energy01 > 0.3 ? flaw(0.03) : lump.detail), drawn01 } });
}

function weldBlow(lump: Lump, energy01: number, zone: number, result: (after: Lump, more?: Partial<LumpBlowResult>) => LumpBlowResult): LumpBlowResult {
  const seam = lump.detail.seam!;
  const middle = (LUMP.zones - 1) / 2;
  const inner = zone === middle ? null : zone < middle ? zone + 1 : zone - 1;
  // Struck before its neighbour toward the middle, a part shuts the slag in. A tap does not reach the seam.
  const shares: Readonly<Record<WeldFault, number>> = {
    cold: ramp(lump.tempK, LUMP.weldFromK, LUMP.weldK), dirty: seam.sand ? 1 : 0.35, inward: inner !== null && seam.held[inner]! === 0 ? 0.5 : 1,
    light: ramp(energy01, 0.12, 0.35), burnt: lump.tempK > LUMP.burnsK ? 0.6 : 1,
  };
  const good = Object.values(shares).reduce((all, share) => all * share, 1);
  const [fault, by] = (Object.entries(shares) as [WeldFault, number][]).reduce((least, one) => (one[1] < least[1] ? one : least));
  const better = good > seam.held[zone]!;
  const held = seam.held.map((was, i) => (better && i === zone ? good : was));
  const worst = seam.worst.map((was, i) => (better && i === zone ? { by, fault } : was));
  const open = { ...lump, detail: { ...lump.detail, seam: { ...seam, held, worst } } };
  if (held.some((one) => one === 0)) return result(open);
  const quality = held.reduce((a, b) => a + b, 0) / held.length;
  if (quality < 0.5) return result({ ...lump, detail: { ...lump.detail, seam: null, drawn01: 1, flaw01: clamp01(lump.detail.flaw01 + 0.1) } },
    { weld: 'opened', fault: worst.reduce((least, one) => (one.by < least.by ? one : least)).fault });
  const welded = lose(lump, 0.1, 1 - (1 - 0.55 * quality) * 0.9);
  return result({
    ...welded, iron: { ...welded.iron, c: welded.iron.c * 0.97 }, origin: { ...lump.origin, folds: (lump.origin.folds ?? 0) + 1 },
    detail: { ...lump.detail, seam: null, drawn01: 0.35, flaw01: Math.max(lump.detail.flaw01 * 0.7, quality > 0.9 ? 0 : 1 - quality) },
  }, { weld: 'took' });
}

export const turnLump = (lump: Lump): Lump => ({ ...lump, detail: { ...lump.detail, side: (lump.detail.side + 1) % 4, run: 0 } });

/** Why it cannot be cut half through and laid on itself, or cut into bars; null when it can. */
export function notReady({ solid01, tempK, detail }: Lump, to: 'fold' | 'part'): string | null {
  if (solid01 < LUMP.block01) return 'It is still a sponge. Close it first.';
  if (detail.seam && to === 'fold') return 'It is folded already.';
  if (!detail.seam && detail.drawn01 < 1) return 'It is too thick yet. Beat it out longer.';
  return tempK < LUMP.worksK ? 'It is too cold to cut.' : null;
}
export const foldLump = (lump: Lump): Lump =>
  ({ ...lump, detail: { ...lump.detail, seam: { held: new Array<number>(LUMP.zones).fill(0), sand: false, worst: new Array(LUMP.zones).fill({ by: 0, fault: 'cold' }) } } });
/** Sand melts on orange iron and floats the scale out of the seam. On cooler iron it only lies there. */
export const sandLump = (lump: Lump): Lump =>
  (lump.detail.seam && lump.tempK >= LUMP.worksK ? { ...lump, detail: { ...lump.detail, seam: { ...lump.detail.seam, sand: true } } } : lump);

/** Cut into bars of the anvil's size, and a short one if enough is left. A seam that never held stays in them, open. */
export function partLump(lump: Lump): { barsM: number[]; scrapKg: number; flaw01: number } {
  const kgPerM = LUMP.thickM * LUMP.thickM * LUMP.ironKgM3;
  const allM = lump.massKg / kgPerM;
  const whole = Math.floor(allM / LUMP.barM + 1e-9), leftM = allM - whole * LUMP.barM;
  const barsM = new Array<number>(whole).fill(LUMP.barM);
  if (leftM >= LUMP.shortestM) barsM.push(leftM);
  const { seam, flaw01 } = lump.detail;
  const weakest = seam ? 1 - Math.min(...seam.held) : 0;
  return { barsM, scrapKg: leftM >= LUMP.shortestM ? 0 : leftM * kgPerM, flaw01: Math.max(flaw01, weakest) };
}
