/**
 * Replay fix Q1 (docs/16): why a quench came out hard or soft, in the smith's words. The core remembers the stations
 * under the water or the oil as the piece went in (`quenchEntry`), then each frame reads them again (`quenchNow`)
 * and says what `quenchVerdict` decides. Pure rules.
 *
 * Why a blade comes out soft: a thin section cools fast in the air. Once below Ac1 its austenite starts its count
 * toward pearlite (the Scheil sum, `SteelPhases.incubation`), and the quench adds to that count as it passes the
 * C-curve's nose. A section that sat below Ac1 for a while before going in can turn to pearlite in an oil quench
 * that would have hardened it had it gone in straight from the fire. The austenite itself barely drops before then
 * (the round-2 knife went in at 0.92), so the count, not the austenite, marks it.
 */
import { roundedC } from './heat';

/** Per-station readings over the whole bar, tang end first (`SimSnapshot` fields). */
export interface QuenchStations {
  surfaceK: ArrayLike<number>;
  austenite: ArrayLike<number>;
  /** Highest austenite since the last transformation cycle ended (`SteelPhases.peakAustenite`). */
  peakAustenite: ArrayLike<number>;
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
   * Per station of the bar (1 or 0): it held austenite but had cooled below Ac1 long enough for pearlite to start
   * counting before it went in.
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
/** From this hardness the steel reads as hard. */
const HARD_HRC = 50;
/** Below this the Rockwell C number means little (the scale is extended down for soft steel). */
const SOFT_HRC = 20;

export const COOLED_REMARK = 'Part of the blade had cooled below critical heat before it went in — it stayed soft there. Quench straight from the fire.';
export const LEAVE_IN_REMARK = 'The thick end is still above the hardening point — leave it in.';
const LEAVE_IN_EVEN_REMARK = 'It is still above the hardening point — leave it in.';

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
    if (s.peakAustenite[i]! >= AUSTENITIZED01 && tK < steel.ac1K && s.incubation[i]! >= LATE_INCUBATION) {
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
 * - "The thick end is still above the hardening point — leave it in": until the hottest station under the quench
 *   passes Ms (24 mm stock takes half a minute in the oil);
 * - "Hard: about N HRC at the edge": once the hottest is `SETTLE_K` below Ms, so the number is nearly final.
 * A quench that was never going to harden (a cold dip after tempering) says nothing.
 */
export function quenchVerdict(entry: QuenchEntry, now: QuenchNow, steel: SteelPoints): QuenchVerdict | null {
  if (!entry.hardening) return null;
  if (now.lateSoftM >= LOST_MIN_M) return { kind: 'cooled', text: COOLED_REMARK };
  if (now.hottestK > steel.msK) return { kind: 'leaveIn', text: entry.thickEnd ? LEAVE_IN_REMARK : LEAVE_IN_EVEN_REMARK };
  if (now.hottestK > steel.msK - SETTLE_K) return null;
  const hrc = Math.round(now.hardestHRC);
  const text = hrc >= HARD_HRC ? `Hard: about ${hrc} HRC at the edge.`
    : hrc >= SOFT_HRC ? `Only partly hardened: about ${hrc} HRC at its hardest.` : 'It stayed soft.';
  return { kind: 'hard', text };
}

/** The tub and oil pot prompts' tail: the hottest station's heat. */
export const quenchHeatTail = (hottestK: number): string => `hottest ${roundedC(hottestK)} °C`;
