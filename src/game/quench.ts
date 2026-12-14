/**
 * Replay fix Q1 (docs/16): why a quench came out hard or soft, in the smith's words. The core remembers the stations
 * under the water or the oil as the piece went in (`quenchEntry`), then each frame reads them again (`quenchNow`)
 * and steps the watch (`stepQuench`): what `quenchVerdict` decides, said once, and the finish of a worked piece
 * that comes with the last word (review C8). Pure rules.
 *
 * Why a blade comes out soft: a thin section cools fast in the air. Once below Ac1 its austenite starts its count
 * toward pearlite (the Scheil sum, `SteelPhases.incubation`), and the quench adds to that count as it passes the
 * C-curve's nose. A section that sat below Ac1 for a while before going in can turn to pearlite in an oil quench
 * that would have hardened it had it gone in straight from the fire. The austenite itself barely drops before then
 * (the round-2 knife went in at 0.92), so the count, not the austenite, marks it.
 */
import { SIM, TEMP_K } from '../contracts/constants';
import type { StationEffect } from '../contracts/station';
import type { PieceStatus } from '../contracts/workpiece';
import { roundedC } from './heat';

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
  /** Martensite start: the hardening point. */
  msK: number;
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
}

/** What the quench reads now, over the same stations. */
export interface QuenchNow {
  hottestK: number;
  /** The hardest station under the quench (HRC). */
  hardestHRC: number;
  /** The length (m) of the stations that went in late and have already turned more than half soft. */
  lateSoftM: number;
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
const LIVE_AUSTENITE01 = 0.25;
/** A piece that went in at least this hot (K) was meant to harden. */
const HOT_ENTRY_K = 900;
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
 * Review C6: and until the hardest station has risen less than this (HRC) over the last second of sim time. In an
 * even blade every station cools together, so at Ms − 60 K the hardest is still 6-7 HRC short of its final number;
 * at this rate it is within 1 (30 × 4 mm in oil says 62.2 at 53 s against a final 62.9; in the tub 65.0 at 18 s
 * against 65.5). A tenth of an HRC a second left the oil blades 1.2-1.6 short.
 */
export const SETTLED_HRC_PER_S = 0.05;
/** A worked piece quenched cold is finished, as bare metal: the whole bar below about 220 °C. */
export const FINISH_BELOW_K = TEMP_K.ambient + 200;
/** From this hardness the steel reads as hard. */
const HARD_HRC = 50;
/** Below this the Rockwell C number means little (the scale is extended down for soft steel). */
const SOFT_HRC = 20;

export const COOLED_REMARK = 'Part of the blade had cooled below critical heat before it went in — it stayed soft there. Quench straight from the fire.';
export const LEAVE_IN_REMARK = 'The thick end is still above the hardening point — leave it in.';
const LEAVE_IN_EVEN_REMARK = 'It is still above the hardening point — leave it in.';
/** Below Ms, until the number settles: martensite is still forming in steel turning hard, so it is not done either. */
export const STILL_HARDENING_REMARK = 'It is still hardening — leave it in.';
/** U1: the quench finishes a worked piece as bare metal; the grip is the smith's choice. */
export const QUENCH_FINISHED_REMARK = 'Finished. Press I to inspect the piece in hand. H adds a grip at the anvil.';
/** C8: the same, said with the hardness that ends a hardening quench. */
const FINISHED_TAIL = 'Finished — H adds a grip at the anvil.';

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

/** The quench's memory of the piece going in. `area` is each station's cross-section (m²). */
export function quenchEntry(s: QuenchStations, area: ArrayLike<number>, span: StationSpan, steel: SteelPoints): QuenchEntry {
  const late = new Uint8Array(s.surfaceK.length);
  let hardening = false, minArea = Infinity, maxArea = 0;
  for (let i = span.first; i <= span.last; i++) {
    const tK = s.surfaceK[i]!;
    if (s.austenite[i]! >= AUSTENITIZED01 || tK >= HOT_ENTRY_K) hardening = true;
    // Review C5: austenite now, not at its peak this cycle. A hardened piece keeps its peak (retained austenite never
    // ends the cycle) and its count, so a re-dip, or a dip after the plate, would otherwise read as late.
    if (s.austenite[i]! >= LIVE_AUSTENITE01 && tK < steel.ac1K && s.incubation[i]! >= LATE_INCUBATION) {
      late[i] = 1;
      hardening = true;
    }
    minArea = Math.min(minArea, area[i]!);
    maxArea = Math.max(maxArea, area[i]!);
  }
  return { hardening, late, thickEnd: maxArea > THICK_RATIO * minArea };
}

/** The stations under the quench, read now. `ds` is each station's length (m). */
export function quenchNow(s: QuenchedStations, ds: ArrayLike<number>, span: StationSpan, entry: QuenchEntry): QuenchNow {
  let hottestK = -Infinity, hardestHRC = -Infinity, lateSoftM = 0;
  for (let i = span.first; i <= span.last; i++) {
    hottestK = Math.max(hottestK, s.surfaceK[i]!);
    hardestHRC = Math.max(hardestHRC, s.hardnessHRC[i]!);
    if (entry.late[i] && 1 - s.austenite[i]! - s.martensite[i]! > SOFT_SHARE) lateSoftM += ds[i]!;
  }
  return { hottestK, hardestHRC, lateSoftM };
}

/**
 * What the smith is told about a quench, or null for nothing (yet):
 * - "Part of the blade had cooled below critical heat before it went in": as soon as 2 cm of the stations that went
 *   in late have turned more than half soft, which the quench cannot undo (a thin blade gets there in seconds);
 * - "… still above the hardening point — leave it in": until the hottest station under the quench passes Ms (24 mm
 *   stock takes half a minute in the oil); then "It is still hardening — leave it in" until the number settles;
 * - "Hard: about N HRC at the edge": once the hottest is `SETTLE_K` below Ms and the hardest has risen less than
 *   `SETTLED_HRC_PER_S` over the last second (`riseHRC`, Infinity before a second of readings), within 1 HRC of final.
 * `said` holds the verdicts already given this quench: "cooled" is said once, then the watch goes on to the hardness,
 * which can then be no better than "Only partly hardened".
 * A quench that was never going to harden (a cold dip after tempering) says nothing.
 */
export function quenchVerdict(
  entry: QuenchEntry, now: QuenchNow, steel: SteelPoints, riseHRC: number, said: ReadonlySet<QuenchVerdictKind> = new Set(),
): QuenchVerdict | null {
  if (!entry.hardening || said.has('hard')) return null;
  if (!said.has('cooled') && now.lateSoftM >= LOST_MIN_M) return { kind: 'cooled', text: COOLED_REMARK };
  if (now.hottestK > steel.msK) return { kind: 'leaveIn', text: entry.thickEnd ? LEAVE_IN_REMARK : LEAVE_IN_EVEN_REMARK };
  if (now.hottestK > steel.msK - SETTLE_K || !(riseHRC < SETTLED_HRC_PER_S)) {
    // Only steel that is turning hard is "still hardening"; a piece staying soft just waits for its verdict.
    return now.hardestHRC >= SOFT_HRC ? { kind: 'leaveIn', text: STILL_HARDENING_REMARK } : null;
  }
  const hrc = Math.round(now.hardestHRC);
  // Part of it already went soft (said as "cooled"), so however hard the rest, it is only partly hardened.
  const text = hrc >= HARD_HRC && !said.has('cooled') ? `Hard: about ${hrc} HRC at the edge.`
    : hrc >= SOFT_HRC ? `Only partly hardened: about ${hrc} HRC at its hardest.` : 'It stayed soft.';
  return { kind: 'hard', text };
}

/** The core's record of the quench the piece is in: carried from frame to frame, stepped by `stepQuench`. */
export interface QuenchWatch {
  entry: QuenchEntry;
  /** The verdicts said this quench ("leave it in" is never added: it repeats on its interval). */
  said: ReadonlySet<QuenchVerdictKind>;
  /** The hardest station's HRC by sim tick, over the last second or so, oldest first (C6). */
  recent: readonly { tick: number; hrc: number }[];
}

/** What the watch reads each frame besides the stations under the quench. */
export interface QuenchFacts {
  /** The sim tick of the snapshot read: the hardness trend runs in sim time. */
  tick: number;
  /** The hottest surface of the whole bar, the part above the bath too. */
  maxSurfaceK: number;
  status: Readonly<PieceStatus>;
}

/** How often "leave it in" may repeat while the piece cools (s). */
const LEAVE_IN_EVERY_S = 8;
const TICKS_PER_S = Math.round(1 / SIM.dt);

export const newQuenchWatch = (entry: QuenchEntry): QuenchWatch => ({ entry, said: new Set(), recent: [] });

/**
 * One frame of a quench: the verdict, if it is new, and the finish of a worked piece (U1, review C8). A hardening
 * quench finishes the piece with its last word, the hardness, once the whole bar is also below `FINISH_BELOW_K`;
 * said together they are one remark. A quench that was never going to harden (a cold piece, mild steel that never
 * reached its critical heat) finishes it below `FINISH_BELOW_K`, as before.
 */
export function stepQuench(
  watch: QuenchWatch, now: QuenchNow, facts: QuenchFacts, steel: SteelPoints,
): { watch: QuenchWatch; effects: StationEffect[] } {
  // Keep the newest reading at least a second old, and every one after it.
  const last = watch.recent.at(-1);
  const recent = last && facts.tick < last.tick ? [] : [...watch.recent];
  if (!last || facts.tick !== last.tick) recent.push({ tick: facts.tick, hrc: now.hardestHRC });
  while (recent.length > 1 && recent[1]!.tick <= facts.tick - TICKS_PER_S) recent.shift();
  const riseHRC = recent[0]!.tick <= facts.tick - TICKS_PER_S ? now.hardestHRC - recent[0]!.hrc : Infinity;

  const said = new Set(watch.said);
  const effects: StationEffect[] = [];
  const verdict = quenchVerdict(watch.entry, now, steel, riseHRC, said);
  let finalText: string | null = null;
  if (verdict?.kind === 'leaveIn') {
    effects.push({ type: 'remark', key: 'quenchLeaveIn', everyS: LEAVE_IN_EVERY_S, text: verdict.text });
  } else if (verdict) {
    said.add(verdict.kind);
    if (verdict.kind === 'hard') finalText = verdict.text;
    else effects.push({ type: 'remark', text: verdict.text });
  }

  const { worked, finished } = facts.status;
  const cold = facts.maxSurfaceK < FINISH_BELOW_K;
  const finishes = worked && !finished && cold && (!watch.entry.hardening || said.has('hard'));
  if (finishes) effects.push({ type: 'status', patch: { finished: true, decorativeGrip: false } });
  if (finalText) effects.push({ type: 'remark', text: finishes ? `${finalText} ${FINISHED_TAIL}` : finalText });
  else if (finishes) effects.push({ type: 'remark', text: QUENCH_FINISHED_REMARK });
  return { watch: { entry: watch.entry, said, recent }, effects };
}

/** The tub and oil pot prompts' tail: the hottest station's heat. */
export const quenchHeatTail = (hottestK: number): string => `hottest ${roundedC(hottestK)} °C`;
