/**
 * Strike v2 phase C: what a blow's damage and parting mean for the piece (docs/16 Decisions 1, docs/17 §4.6–4.7).
 * Pure. The core asks it after each blow that lands and carries the answer out: the cut through the forge's
 * `sever`, the `offcut`, the words.
 *
 * The gate is split. A web driven through under a narrow die always parts: that is cutting, and M4's hot cut builds
 * on it. A fracture, crack damage reaching 1, parts only with Real damage on; with it off the damage stops at 1,
 * shows on the steel, and is said.
 */
import type { PartCause } from '../contracts/billet';
import type { Happening } from '../contracts/journey';

/** From here a crack shows on the steel and stays; below it the damage is incubation, which anneals out. */
export const CRACK_SEEN = 0.3;
/** From here the crack is said to be opening. */
export const CRACK_OPENING = 0.7;

export interface BreakFacts {
  /** `StrikeResult.partCause`: undefined when the forge found the bar holding. */
  cause: PartCause | undefined;
  /** The Real damage setting. */
  realDamage: boolean;
  /**
   * The highest crack along the bar before this blow (the snapshot's), and after it (each station's crack plus the
   * blow's damage, at most 1).
   */
  crackBefore: number;
  crackAfter: number;
  /** The blow landed below the steel's working floor (`StrikeResult.cold`). */
  cold: boolean;
  /** The end that would fall: the one not in the tongs. */
  falls: 'tang end' | 'tip';
  /** What opened the crack this blow added, when the bar holds. Absent: iron nobody analysed. */
  crackCause?: PartCause;
  /** The forge's `sever` at the part would leave enough in the tongs to hold. */
  keepable: boolean;
}

export interface BreakRemark {
  text: string;
  key?: string;
  everyS?: number;
}

export interface BreakOutcome {
  /** Cut the bar where it parts, keep the side in the tongs and drop the rest as an offcut. */
  parts: boolean;
  /** What to say, or null. */
  remark: BreakRemark | null;
}

export const NEARLY_THROUGH_REMARK = 'Nearly through, but too little would be left in the tongs: cut it at the vise.';
export const WOULD_BREAK_REMARK = 'That would have broken it.';
export const OPENING_REMARK = 'The crack is opening.';

/** How a break looks, as the ledger hears of it. */
export type BreakLook = Extract<Happening, { type: 'tore' }>['look'];
const LOOKS: Record<Exclude<PartCause, 'through'>, BreakLook> = {
  hotShort: 'raggedHot', coldShort: 'flatCold', slag: 'alongTheBar', burnt: 'burnt', fracture: 'overworked',
};
/** Null for a bar cut through. */
export const breakLook = (cause: PartCause): BreakLook | null => (cause === 'through' ? null : LOOKS[cause]);

/** The two faces of this break scale over as they open. The others show bright metal. */
export const scalesOver = (look: BreakLook): boolean => look !== 'flatCold' && look !== 'overworked';

/**
 * What a smith sees where the iron itself is at fault (docs/04 §7): the look first, then what to do about it. Said as
 * the crack opens and again as it parts, so the cause is learned before the bar is lost.
 */
const FLAWS: Record<Exclude<BreakLook, 'overworked'>, { cracks: string; parts: string }> = {
  raggedHot: {
    cracks: 'Ragged dark tears open across the edges. This iron will not take a red heat: work it bright yellow, or dull.',
    parts: 'It tears apart at a red heat, ragged and dark.',
  },
  flatCold: {
    cracks: 'A bright crack jumps across it. This iron is brittle cold: strike lightly, or warm it.',
    parts: 'It snaps clean across: a flat, bright, coarse break. This iron is brittle cold.',
  },
  alongTheBar: {
    cracks: 'A crack runs along the bar, dark inside. There is slag in it: it will not bend or spread far.',
    parts: 'It splits along its strings of slag, dark inside.',
  },
  burnt: { cracks: 'Burnt grains open under the hammer.', parts: 'It breaks like old mortar. The steel is burnt.' },
};

const flawOf = (cause: PartCause | undefined) => {
  const look = cause === undefined ? null : breakLook(cause);
  return look === 'overworked' ? null : look;
};

/** The words for a crack that has just begun to show: blame the cold only when the blow was struck cold. */
export const crackSeenRemark = (cold: boolean): string =>
  cold ? 'Hairline cracks along the edge. It is too cold for this steel: back to the fire.' : 'Hairline cracks along the edge.';

export function partRemark(cause: PartCause, falls: BreakFacts['falls'], cold: boolean): string {
  if (cause === 'through') return `The ${falls} parts and falls: you drove it through.`;
  const flaw = flawOf(cause);
  return `${flaw ? FLAWS[flaw].parts : `It snaps${cold ? ', worked too cold' : ''}.`} The ${falls} falls.`;
}

/**
 * Whether the blow parts the bar, and what to say. In order: a part (through always, a fracture with Real damage);
 * a part refused because too little would be left to hold; a fracture Real damage holds back; the crack crossing
 * `CRACK_OPENING`; the crack crossing `CRACK_SEEN`.
 */
export function breakOutcome(facts: Readonly<BreakFacts>): BreakOutcome {
  const { cause, realDamage, crackBefore, crackAfter, cold, falls, keepable } = facts;
  const wouldPart = cause === 'through' || (cause !== undefined && realDamage);
  if (wouldPart && keepable) return { parts: true, remark: { text: partRemark(cause!, falls, cold) } };
  if (wouldPart) return { parts: false, remark: { text: NEARLY_THROUGH_REMARK, key: 'nearlyThrough', everyS: 10 } };
  if (cause !== undefined) return { parts: false, remark: { text: WOULD_BREAK_REMARK, key: 'wouldBreak', everyS: 20 } };
  const flaw = flawOf(facts.crackCause);
  if (flaw && crackBefore < CRACK_SEEN && crackAfter >= CRACK_SEEN) {
    return { parts: false, remark: { text: FLAWS[flaw].cracks, key: `flaw-${flaw}`, everyS: 20 } };
  }
  if (crackBefore < CRACK_OPENING && crackAfter >= CRACK_OPENING) {
    return { parts: false, remark: { text: OPENING_REMARK, key: 'crackOpening', everyS: 20 } };
  }
  if (crackBefore < CRACK_SEEN && crackAfter >= CRACK_SEEN) {
    return { parts: false, remark: { text: crackSeenRemark(cold), key: 'crackSeen', everyS: 20 } };
  }
  return { parts: false, remark: null };
}
