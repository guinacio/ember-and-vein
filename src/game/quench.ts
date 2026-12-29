/**
 * Replay fix Q1 (docs/16): why a quench came out hard or soft, in the smith's words. The core remembers the stations
 * under the water or the oil as the piece went in (`quenchEntry`), then each frame reads them again (`quenchNow`)
 * and steps the watch (`stepQuench`): what `quenchVerdict` decides, said once, and the finish of a worked piece
 * that comes with the last word (review C8). Lifted out before that word, the piece is told what lifting it means
 * (`liftRemark`) and watched on in hand until it settles (round 3). Pure rules.
 *
 * Why a blade comes out soft: a thin section cools fast in the air. Once below Ac1 its austenite starts its count
 * toward pearlite (the Scheil sum, `SteelPhases.incubation`), and the quench adds to that count as it passes the
 * C-curve's nose. A section that sat below Ac1 for a while before going in can turn to pearlite in an oil quench
 * that would have hardened it had it gone in straight from the fire. The austenite itself barely drops before then
 * (the round-2 knife went in at 0.92), so the count, not the austenite, marks it.
 */
import { TEMP_K } from '../contracts/constants';
import type { StationEffect } from '../contracts/station';
import type { PieceStatus } from '../contracts/workpiece';
import type { Hint } from '../contracts/presentation';
import { TIP_DIP_M } from './hands';
import { roundedC } from './heat';
import { teach } from './lessons';

/** Per-station readings over the whole bar, tang end first (`SimSnapshot` fields). */
export interface QuenchStations {
  surfaceK: ArrayLike<number>;
  austenite: ArrayLike<number>;
  /** Scheil sum toward pearlite since the station last left the austenite field (`SteelPhases.incubation`). */
  incubation: ArrayLike<number>;
}

/** The same stations once the quench has worked on them. */
export interface QuenchedStations {
  surfaceK: ArrayLike<number>;
  austenite: ArrayLike<number>;
  martensite: ArrayLike<number>;
  hardnessHRC: ArrayLike<number>;
  /**
   * Round 3: the hardness each station will have once cooled on to the bath, or the air in hand, as the sim's own
   * martensite law makes it from the austenite it still holds (`settledHRC` in the sim).
   */
  settledHRC: ArrayLike<number>;
}

/** Stations `first..last`, inclusive, lie under the quench. */
export interface StationSpan {
  first: number;
  last: number;
}

/** The steel's critical points (K). */
export interface SteelPoints {
  /** Austenite starts to form above this; below it, it turns to pearlite. */
  ac1K: number;
  /** Martensite start: hardening begins as the steel cools past it. */
  msK: number;
  /** The nose of the C-curve: austenite above it in the air turns soft before it can harden. */
  noseK: number;
}

/** What the quench found as the piece went in. */
export interface QuenchEntry {
  /** A hardening quench: some station under it held austenite, went in glowing, or went in late. A cold dip is not. */
  hardening: boolean;
  /**
   * Per station of the bar (1 or 0): it still held austenite (not yet quenched) but had cooled below Ac1 long enough
   * for pearlite to start counting before it went in.
   */
  late: Uint8Array;
  /** The sections under the quench differ (a blade with a thick end), not one even bar. */
  thickEnd: boolean;
  /** Some of it was all austenite: had it the carbon, the quench would harden it there. Absent: nobody saw it go in. */
  hotEnough?: boolean;
  /** The hottest of it as it went in (K). 0: nobody saw it. */
  wentInK: number;
}

/**
 * Round 3b: how hard a run of stations is, and whether that is settled. The one reading the quench's verdict and the
 * result line under a finished piece both take (`hardnessReading`), so the two cannot disagree.
 */
export interface HardnessReading {
  /**
   * No station that still holds live austenite (`LIVE_AUSTENITE01`) is above Ms − `SETTLE_K`: nothing but martensite
   * forms from here, so `settledHRC` is what the piece will be once cooled on. False for a piece still hot from the fire.
   */
  settled: boolean;
  /** The hardest station now (HRC). Hot austenite counts here as about 22 HRC: read it only once settled. */
  hardestHRC: number;
  /** The hardest it will be once cooled on (HRC): `hardestHRC` plus the hardening still to come. */
  settledHRC: number;
  /**
   * docs/18 Q3: the softest of the hardened stations (martensite at least half) once cooled on (HRC), so a temper or a
   * dry-ground patch shows beside the hardest. `settledHRC` when no station has hardened. Always set by
   * `hardnessReading`; optional so a reading built by hand reads as one even piece.
   */
  softestHRC?: number;
}

/** What the quench reads now, over the same stations. */
export interface QuenchNow extends HardnessReading {
  hottestK: number;
  /** The length (m) of the stations that went in late and have already turned more than half soft. */
  lateSoftM: number;
  /** The bar is held less deep than the tongs allow, so only its tip is under. Absent reads as a whole dip. */
  tipOnly?: boolean;
}

export type QuenchVerdictKind = 'cooled' | 'leaveIn' | 'hard';

export interface QuenchVerdict {
  kind: QuenchVerdictKind;
  text: string;
}

/** A station counts as austenitized this heat from this much austenite. */
const AUSTENITIZED01 = 0.5;
/**
 * C5: a station still holds this much austenite when it has not been quenched yet. What a quench leaves behind is
 * less: 0.8 % C keeps at most about 0.17 retained austenite in the oil, 0.11 in the tub. The latest stations of the
 * round-2 knife had already begun to turn in the air and went in at 0.31, so the bar is not `AUSTENITIZED01`.
 */
export const LIVE_AUSTENITE01 = 0.25;
/** From this much austenite nothing is left that more heat would have turned. */
const ALL_AUSTENITE01 = 0.95;
/** A piece that went in at least this hot (K) was meant to harden. */
const HOT_ENTRY_K = 900;
/** And one that still hissed like this (K) may have been, by somebody who took too long over it. A Journey says so. */
const HISSES_K = 600;
/** Cold enough for a file (K). */
const FILED_K = 420;
/**
 * The Scheil sum that marks a station as gone in late. A prompt quench enters at 0; the round-2 knife's blade, held
 * in the air until its thick end cooled, entered at about 2.1; a station at the very edge of the fire may reach 1.
 */
const LATE_INCUBATION = 0.5;
/**
 * A station with more than this share turned to pearlite or ferrite (neither austenite nor martensite) is soft for
 * good: the quench cannot undo it. A prompt 3.6 mm high-carbon blade in oil turns about 0.1; the late knife most.
 */
const SOFT_SHARE = 0.5;
/** "Part of the blade": at least this much bar (m) went in late and came out soft, not a station at the fire's edge. */
const LOST_MIN_M = 0.02;
/** Sections differing by more than this ratio make a thick end. */
const THICK_RATIO = 1.5;
/** Martensite keeps forming as the steel falls below Ms: a verdict waits until the stations are this far below. */
export const SETTLE_K = 60;
/**
 * Review C6, round 3: and until the hardening still to come (`settledHRC − hardestHRC`) is less than this (HRC). In
 * an even blade every station cools together, so at Ms − 60 K the hardest is still 6-7 HRC short of its final
 * number. The still-to-come is what the sim's martensite law will add as the piece cools on to the bath, so the
 * verdict no longer depends on how fast it is cooling (a rise-rate test did: 24 mm stock in the tub still hardening
 * at 98 °C with 2 HRC to come, and the same test let oil blades speak 1.2-1.6 HRC short).
 */
export const TO_COME_HRC = 1;
/** A worked piece quenched cold is finished, as bare metal: the whole bar below about 220 °C. */
export const FINISH_BELOW_K = TEMP_K.ambient + 200;
/** From this hardness the steel reads as hard. */
const HARD_HRC = 50;
/** Below this the Rockwell C number means little (the scale is extended down for soft steel). */
const SOFT_HRC = 20;

/** How a quench left the steel. The verdict on the screen and a Journey's ledger both take it from `cameOut`. */
export type CameOut = 'hard' | 'partly' | 'soft';
/** Carbon (%) from which a quench does something (docs/00). */
export const HARDENS_FROM_C = 0.3;
/** `settledHRC` is the hardest of it once cooled on. However hard that is, with a part gone soft it is only partly hardened. */
export const cameOut = (settledHRC: number, partSoft: boolean): CameOut => {
  const hrc = Math.round(settledHRC);
  return hrc < SOFT_HRC ? 'soft' : hrc >= HARD_HRC && !partSoft ? 'hard' : 'partly';
};
/** Part of the blade had cooled before it went in, and stayed soft for it. */
export const partWentSoft = (now: Pick<QuenchNow, 'lateSoftM'>): boolean => now.lateSoftM >= LOST_MIN_M;

export const COOLED_REMARK = 'Part of it had cooled below critical heat before it went in — it stayed soft there. Quench straight from the fire.';
/**
 * "May": thick stock in water loses 17 HRC lifted there, but in the oil less than 1 for most of the time this is said
 * (review of round 6). `LIFTED_ABOVE_MS_REMARK` says the same.
 */
export const LEAVE_IN_REMARK = 'Leave it in: the thick end is still too hot to be hard, and may come out softer.';
export const LEAVE_IN_EVEN_REMARK = 'Leave it in: it is still too hot to be hard, and may come out softer.';
/** Below Ms, until the number settles: martensite is still forming in steel turning hard, so it is not done either. */
export const STILL_HARDENING_REMARK = 'Leave it in: it is still hardening.';
/** U1: the quench finishes a worked piece as bare metal; the grip is the smith's choice. */
export const QUENCH_FINISHED_REMARK = 'Finished. Press I to inspect the piece in hand. H adds a grip at the anvil.';
/** C8: the same, said with the hardness that ends a hardening quench. */
const FINISHED_TAIL = 'Finished — H adds a grip at the anvil.';
/**
 * Round 3: said as a hardening piece leaves the bath before its verdict, by the state of its stations then. Measured
 * (30 × 4 mm high-carbon in oil, final 62.9 HRC left in): lifted with stations above the nose at 600-700 °C, 50-52 HRC
 * and nearly all of it soft; above Ms at 400-500 °C, 54-56 with most of it soft, at 240-300 °C 58-60. Round 3b: just
 * above Ms the C-curve is shut and it is the air's slow temper that costs hardness, and not always (the round-2 knife
 * lifted at 240 °C, 17 K above Ms, reached 63.55 against 62.85 left in), so above Ms it "may" come out less hard.
 */
export const LIFTED_GLOWING_REMARK = 'Out of the bath too soon: part of it is still hot enough to go soft in the air.';
export const LIFTED_ABOVE_MS_REMARK = 'Out of the bath early: it hardens on in the air as it cools, and may come out less hard.';
export const LIFTED_HARDENING_REMARK = 'Out of the bath: it is cool enough to finish hardening by itself.';

const underCm = (m: number) => `${Math.max(0, Math.round(m * 100))} cm under`;

/**
 * docs/18 Q1: what the wheel says at the tub or the oil pot: how much is under now, or why it did not move. `deltaM`
 * is the change asked for (positive deeper), `movedM` the change made, `underM` the bar under the bath now.
 */
export function dipRemark(deltaM: number, movedM: number, underM: number): string | null {
  if (deltaM === 0) return null;
  if (Math.abs(movedM) > 1e-9) return movedM > 0 ? `Deeper: ${underCm(underM)}.` : `Lifted: ${underCm(underM)}.`;
  return deltaM > 0 ? `That is as deep as the tongs allow: ${underCm(underM)}.` : `That is as shallow as it goes: ${underCm(underM)}.`;
}

/** A tip-first dip: how much is under, or will be with the bar still in the tongs, and where the hand can move it. */
export interface Dip {
  underM: number;
  canDeeper: boolean;
  canLift: boolean;
  inBath: boolean;
}
/**
 * What is taught at the tub and the oil pot. `act`: what `E` does. docs/18 Q1: the wheel moves a tip-first dip (up deeper,
 * down lifts it, as at the hearth), Q goes to the tip alone or back to all of it (round 6 F1), and how much is under is
 * said once that is not all of it. "The tip", not "the edge": on a blade that is the edge along its side.
 */
export const bathHints = (act: string, dip: Dip | null, heat: string | null): readonly Hint[] => [
  { words: act },
  // With the tip alone in it, the heat is that of the tip: over the water it may well glow.
  ...(dip?.canDeeper && dip.inBath ? [{ words: [underCm(dip.underM), heat].filter(Boolean).join(', ') }] : [
    ...(dip?.canDeeper ? [{ words: `${underCm(dip.underM)} when it goes in` }] : []),
    ...(heat ? [{ words: heat }] : []),
  ]),
  ...(dip && (dip.canDeeper || dip.canLift) ? [
    teach('dipTip', ['KeyQ'], dip.canDeeper ? 'Q — all of it' : `Q — only the tip (${Math.round(TIP_DIP_M * 100)} cm)`),
    teach('dipDepth', ['wheel'], 'Wheel — how deep it goes'),
  ] : []),
  ...(dip?.inBath === false ? [teach('layFlat', ['ShiftLeft', 'ShiftRight'], 'Shift + E — lay it in flat')] : []),
];

/**
 * The stations whose middles lie within `from01..to01` of the bar's length (fractions from the tang, as a
 * `Placement` gives them), by the stations' lengths `ds`: forging stretches stations, so an index fraction would not do.
 */
export function stationSpan(ds: ArrayLike<number>, from01: number, to01: number): StationSpan {
  let total = 0;
  for (let i = 0; i < ds.length; i++) total += ds[i]!;
  let first = -1, last = -1, x = 0;
  for (let i = 0; i < ds.length; i++) {
    const mid = (x + ds[i]! / 2) / total;
    x += ds[i]!;
    if (mid < from01 || mid > to01) continue;
    if (first < 0) first = i;
    last = i;
  }
  // A span narrower than a station still holds the nearest one.
  if (first < 0) first = last = Math.min(ds.length - 1, Math.max(0, Math.round(((from01 + to01) / 2) * ds.length - 0.5)));
  return { first, last };
}

/**
 * The quench's memory of the piece going in. `area` is each station's cross-section (m²).
 *
 * docs/18 Q2: `restored` is a piece a loaded save left in the bath, read part way through its quench. The save cannot
 * know how it went in, so no station counts as late (cooled in the bath is not cooled before it); any station under
 * the bath still holding live austenite makes it a hardening quench, so its verdict is still said. Nor can it know
 * whether that was hot enough.
 */
export function quenchEntry(
  s: QuenchStations, area: ArrayLike<number>, span: StationSpan, steel: SteelPoints, restored = false,
): QuenchEntry {
  const late = new Uint8Array(s.surfaceK.length);
  let hardening = false, hotEnough = false, wentInK = 0, minArea = Infinity, maxArea = 0;
  for (let i = span.first; i <= span.last; i++) {
    const tK = s.surfaceK[i]!;
    if (s.austenite[i]! >= AUSTENITIZED01 || tK >= HOT_ENTRY_K) hardening = true;
    if (s.austenite[i]! >= ALL_AUSTENITE01) hotEnough = true;
    wentInK = Math.max(wentInK, tK);
    if (restored) {
      if (s.austenite[i]! >= LIVE_AUSTENITE01) hardening = true;
    } else if (s.austenite[i]! >= LIVE_AUSTENITE01 && tK < steel.ac1K && s.incubation[i]! >= LATE_INCUBATION) {
      // Review C5: austenite now, not at its peak this cycle. A hardened piece keeps its peak (retained austenite never
      // ends the cycle) and its count, so a re-dip, or a dip after the plate, would otherwise read as late.
      late[i] = 1;
      hardening = true;
    }
    minArea = Math.min(minArea, area[i]!);
    maxArea = Math.max(maxArea, area[i]!);
  }
  return { hardening, late, thickEnd: maxArea > THICK_RATIO * minArea, ...(restored ? { wentInK: 0 } : { hotEnough, wentInK }) };
}

/** Round 3b: the hardness of stations `span`, and whether it has settled (`HardnessReading`). */
export function hardnessReading(
  s: Pick<QuenchedStations, 'surfaceK' | 'austenite' | 'martensite' | 'hardnessHRC' | 'settledHRC'>, span: StationSpan,
  steel: SteelPoints,
): HardnessReading {
  let settled = true, hardestHRC = -Infinity, settledHRC = -Infinity, softestHRC = Infinity;
  for (let i = span.first; i <= span.last; i++) {
    if (s.austenite[i]! >= LIVE_AUSTENITE01 && s.surfaceK[i]! > steel.msK - SETTLE_K) settled = false;
    hardestHRC = Math.max(hardestHRC, s.hardnessHRC[i]!);
    settledHRC = Math.max(settledHRC, s.settledHRC[i]!);
    if (s.martensite[i]! >= HARDENED_MARTENSITE01) softestHRC = Math.min(softestHRC, s.settledHRC[i]!);
  }
  return { settled, hardestHRC, settledHRC, softestHRC: Number.isFinite(softestHRC) ? softestHRC : settledHRC };
}

/** docs/18 Q3: a station counts as hardened, for the softest of the hardened, from this share of martensite. */
export const HARDENED_MARTENSITE01 = 0.5;

/** docs/18 Q3: the result line's range, hardest and softest of the hardened, or null until settled (`resultHRC`). */
export const resultRange = (r: HardnessReading): { hardestHRC: number; softestHRC: number } | null =>
  (r.settled ? { hardestHRC: r.settledHRC, softestHRC: r.softestHRC ?? r.settledHRC } : null);

/**
 * Round 3b: the hardness the result line gives, or null while the piece has not settled (still hot from the fire,
 * or still hardening). The settled number is the one the verdict gives; it meets the live one as the piece cools on,
 * and follows the plate's temper.
 */
export const resultHRC = (r: HardnessReading): number | null => (r.settled ? r.settledHRC : null);

/** The stations under the quench, read now. `ds` is each station's length (m). */
export function quenchNow(
  s: QuenchedStations, ds: ArrayLike<number>, span: StationSpan, entry: QuenchEntry, steel: SteelPoints,
): QuenchNow {
  let hottestK = -Infinity, lateSoftM = 0;
  for (let i = span.first; i <= span.last; i++) {
    hottestK = Math.max(hottestK, s.surfaceK[i]!);
    if (entry.late[i] && 1 - s.austenite[i]! - s.martensite[i]! > SOFT_SHARE) lateSoftM += ds[i]!;
  }
  return { ...hardnessReading(s, span, steel), hottestK, lateSoftM };
}

/**
 * What the smith is told about a quench, or null for nothing (yet):
 * - "Part of the blade had cooled below critical heat before it went in": as soon as 2 cm of the stations that went
 *   in late have turned more than half soft, which the quench cannot undo (a thin blade gets there in seconds);
 * - "Leave it in: … still too hot to be hard": until the hottest station under the quench passes Ms (24 mm stock
 *   takes half a minute in the oil); then "Leave it in: it is still hardening" until the number settles;
 * - "Hard: about N HRC at the edge", or "at the tip" of a dip that was not whole: once settled (no station holding live austenite is above Ms − `SETTLE_K`) and
 *   less than `TO_COME_HRC` of hardening is still to come. N is the settled number, the one the result line gives.
 * `said` holds the verdicts already given this quench: "cooled" is said once, then the watch goes on to the hardness,
 * which can then be no better than "Only partly hardened". `inHand`: the piece was lifted out before its verdict, so
 * nothing tells it to stay in. Cooling in the air takes minutes where the bath takes seconds: the round-2 knife
 * lifted at 240 °C comes within 1 HRC of its end only after about 9 minutes, a 30 × 4 mm blade after 14. So in hand
 * the verdict comes once it has settled, where nothing but martensite forms any more (the knife
 * at about 3 minutes, the blade at 5-6), and gives the number it will reach once cold, saying so. The air's own low
 * temper over the minutes after takes up to about 1.2 HRC off that number.
 * A quench that was never going to harden (a cold dip after tempering) says nothing. In a Journey `stepQuench` says so of
 * one that went in hot.
 */
export function quenchVerdict(
  entry: QuenchEntry, now: QuenchNow, steel: SteelPoints, said: ReadonlySet<QuenchVerdictKind> = new Set(), inHand = false,
): QuenchVerdict | null {
  if (!entry.hardening || said.has('hard')) return null;
  if (!said.has('cooled') && partWentSoft(now)) return { kind: 'cooled', text: COOLED_REMARK };
  const leaveIn = (text: string): QuenchVerdict | null => (inHand ? null : { kind: 'leaveIn', text });
  if (now.hottestK > steel.msK) return leaveIn(entry.thickEnd ? LEAVE_IN_REMARK : LEAVE_IN_EVEN_REMARK);
  const toCome = !(now.settledHRC - now.hardestHRC < TO_COME_HRC);
  if (!now.settled || (toCome && !inHand)) {
    // Only steel that is turning hard is "still hardening"; a piece staying soft just waits for its verdict.
    return now.settledHRC >= SOFT_HRC ? leaveIn(STILL_HARDENING_REMARK) : null;
  }
  const hrc = Math.round(now.settledHRC);
  const cold = toCome ? ' once cold' : '';
  const text = {
    hard: `Hard: about ${hrc} HRC at the ${now.tipOnly ? 'tip' : 'edge'}${cold}.`,
    partly: `Only partly hardened: about ${hrc} HRC at its hardest${cold}.`,
    soft: 'It stayed soft.',
  }[cameOut(now.settledHRC, said.has('cooled'))];
  return { kind: 'hard', text };
}

const HARD_WORDS = 'Hard: a file skates off it.';
/** What a Journey says after that word: what becomes of the rest, and that hard is brittle until it is tempered. */
function journeyTail(word: string, hard: boolean, { restGoesIn, runsBack }: QuenchFacts): string {
  if (hard && runsBack) return `${word} Take it out while the rest still glows.`;
  if (!restGoesIn) return word;
  return `${word} The rest goes in to cool.${hard ? ' It is brittle like this, until it is tempered.' : ''}`;
}
/**
 * The last word of a Journey's quench: what a file tells of the steel, and what it wanted. The number is on the back of the
 * piece's page in the ledger.
 */
function byTheFile(came: CameOut, { hotEnough }: Pick<QuenchEntry, 'hotEnough'>, cooledFirst: boolean): string {
  if (came === 'hard') return HARD_WORDS;
  const how = came === 'partly' ? 'Harder than it was, but a file still bites.' : 'As soft as it went in: a file bites easily.';
  if (cooledFirst) return `${how} It had cooled on the way: take it straight from the fire, at a full orange.`;
  if (hotEnough === undefined) return how;
  if (!hotEnough) return `${how} It wanted more heat, up to a full orange.`;
  return came === 'partly' ? how : `${how} There is too little carbon in it to harden.`;
}

/** The core's record of the quench the piece is in, or was lifted from: carried along, stepped by `stepQuench`. */
export interface QuenchWatch {
  entry: QuenchEntry;
  /** The verdicts said this quench ("leave it in" is never added in Free forge: there it repeats on its interval). */
  said: ReadonlySet<QuenchVerdictKind>;
  /**
   * Round 3b: the watch's work is done: its last word is said (or a quench that never hardens has none) and the piece
   * is finished by it, or is not one it finishes. A done watch says and does nothing more, so a finish taken off at
   * the anvil (F) stays off.
   */
  done: boolean;
}

/** What the watch reads each frame besides the stations under the quench. */
export interface QuenchFacts {
  /** The hottest surface of the whole bar, the part above the bath too. */
  maxSurfaceK: number;
  status: Readonly<PieceStatus>;
  /** The piece is out of the bath (lifted before the watch was done). */
  inHand: boolean;
  /** In a Journey no piece is ever marked finished: it is what its shape makes it, and it can always go back to the fire. */
  journey?: boolean;
  /** The end in the tongs is still hot, and follows the rest into the water once this quench has had its last word. */
  restGoesIn?: boolean;
  /** Only the end is under, and what glows over it can still run back into it. */
  runsBack?: boolean;
}

/** How often "leave it in" may repeat while the piece cools (s). */
const LEAVE_IN_EVERY_S = 8;

export const newQuenchWatch = (entry: QuenchEntry): QuenchWatch => ({ entry, said: new Set(), done: false });

/** Round 3: the watch goes on in hand only while a hardening quench has not given its verdict. */
export const watchingOn = (watch: QuenchWatch): boolean => watch.entry.hardening && !watch.said.has('hard');

/**
 * One frame of a quench: the verdict, if it is new, and the finish of a worked piece (U1, review C8). A hardening
 * quench finishes the piece with its last word, the hardness, once the whole bar is also below `FINISH_BELOW_K`;
 * said together they are one remark. A quench that was never going to harden (a cold piece, mild steel that never
 * reached its critical heat) finishes it below `FINISH_BELOW_K`, as before.
 */
export function stepQuench(
  watch: QuenchWatch, now: QuenchNow, facts: QuenchFacts, steel: SteelPoints,
): { watch: QuenchWatch; effects: StationEffect[] } {
  if (watch.done) return { watch, effects: [] };
  const said = new Set(watch.said);
  const effects: StationEffect[] = [];
  const verdict = quenchVerdict(watch.entry, now, steel, said, facts.inHand);
  let finalText: string | null = null;
  if (verdict?.kind === 'leaveIn') {
    // A Journey says it once, and what went wrong with the last word: four remarks in ten seconds were none.
    if (!said.has('leaveIn')) effects.push({ type: 'remark', key: 'quenchLeaveIn', everyS: LEAVE_IN_EVERY_S, text: verdict.text });
    if (facts.journey) said.add('leaveIn');
  } else if (verdict) {
    said.add(verdict.kind);
    if (verdict.kind === 'hard') finalText = facts.journey ? byTheFile(cameOut(now.settledHRC, said.has('cooled')), watch.entry, said.has('cooled')) : verdict.text;
    else if (!facts.journey) effects.push({ type: 'remark', text: verdict.text });
  }
  // Too cold to harden at all. A piece that is hard already is only being cooled, and nothing is said of that.
  const tooCold = !!facts.journey && !watch.entry.hardening && watch.entry.wentInK >= HISSES_K;
  if (tooCold && now.hottestK < FILED_K) {
    said.add('hard');
    if (cameOut(now.settledHRC, false) !== 'hard') finalText = byTheFile('soft', { hotEnough: false }, false);
  }

  const { worked, finished } = facts.status;
  const cold = facts.maxSurfaceK < FINISH_BELOW_K;
  const finishes = !facts.journey && worked && !finished && cold && (!watch.entry.hardening || said.has('hard'));
  if (finishes) effects.push({ type: 'status', patch: { finished: true, decorativeGrip: false } });
  if (finalText) effects.push({ type: 'remark', text: finishes ? `${finalText} ${FINISHED_TAIL}` : journeyTail(finalText, finalText === HARD_WORDS, facts) });
  else if (finishes) effects.push({ type: 'remark', text: QUENCH_FINISHED_REMARK });
  const spoken = said.has('hard') || (!watch.entry.hardening && !tooCold);
  const done = spoken && (finishes || !worked || finished || !!facts.journey);
  return { watch: { entry: watch.entry, said, done }, effects };
}

/**
 * Round 3: what lifting a hardening piece out of the bath before its verdict means, by the hottest of its stations
 * under the quench that still hold live austenite (round 3b: `LIVE_AUSTENITE01`, what a quench has not yet turned):
 * above the C-curve's nose, part of it turns soft in the air; above Ms, it goes on hardening in the air and may come
 * out less hard; at or below Ms, it finishes hardening in the air. Null when nothing under the quench holds live
 * austenite: nothing is left to harden, whatever its heat (a late blade already gone soft, mild steel that turned).
 */
export function liftRemark(watch: QuenchWatch, s: Pick<QuenchStations, 'surfaceK' | 'austenite'>, span: StationSpan, steel: SteelPoints): string | null {
  if (!watchingOn(watch)) return null;
  let hottestAusteniteK = -Infinity;
  for (let i = span.first; i <= span.last; i++) {
    if (s.austenite[i]! >= LIVE_AUSTENITE01) hottestAusteniteK = Math.max(hottestAusteniteK, s.surfaceK[i]!);
  }
  if (hottestAusteniteK === -Infinity) return null;
  if (hottestAusteniteK > steel.noseK) return LIFTED_GLOWING_REMARK;
  if (hottestAusteniteK > steel.msK) return LIFTED_ABOVE_MS_REMARK;
  return LIFTED_HARDENING_REMARK;
}

/** Steel that went in like this is glowing or was a moment ago, and would not come out hard. `ds`: each station's length (m). */
export function tooCoolToHarden({ hotEnough, late, wentInK }: QuenchEntry, ds: ArrayLike<number>): boolean {
  let lateM = 0;
  for (let i = 0; i < late.length; i++) if (late[i]) lateM += ds[i]!;
  return wentInK >= HISSES_K && (!hotEnough || lateM >= LOST_MIN_M);
}

/** The tub and oil pot prompts' tail: the hottest station's heat, and before a quench that would be for nothing, that. */
export const quenchHeatTail = (hottestK: number, tooCool = false): string =>
  `hottest ${roundedC(hottestK)} °C${tooCool ? ', too cool to turn hard: back to the fire first' : ''}`;
