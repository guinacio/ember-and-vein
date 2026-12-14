/**
 * Replay fix Q1 (docs/16): why a quench came out hard or soft, in the smith's words. The core remembers the stations
 * under the water or the oil as the piece went in (`quenchEntry`), then each frame reads them again (`quenchNow`)
 * and says what `quenchVerdict` decides. Pure rules.
 */
import { roundedC } from './heat';

/** Per-station readings over the whole bar, tang end first (`SimSnapshot` fields). */
export interface QuenchStations {
  surfaceK: ArrayLike<number>;
  austenite: ArrayLike<number>;
  /** Highest austenite since the last transformation cycle ended (`SteelPhases.peakAustenite`). */
  peakAustenite: ArrayLike<number>;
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
  /** A hardening quench: some station under it held austenite, had lost some, or went in glowing. */
  hardening: boolean;
  /** The least share of its peak austenite any austenitized station under the quench still held, 0..1 (1: none lost). */
  keptAustenite01: number;
  /** The thinnest section under the quench: its surface heat (K) and austenite. */
  thinnestK: number;
  thinnestAustenite01: number;
  /** The sections under the quench differ (a blade with a thick end), not one even bar. */
  thickEnd: boolean;
}

/** What the quench reads now, over the same stations. */
export interface QuenchNow {
  hottestK: number;
  /** The hardest station under the quench (HRC). */
  hardestHRC: number;
}

export type QuenchVerdictKind = 'cooled' | 'leaveIn' | 'hard';

export interface QuenchVerdict {
  kind: QuenchVerdictKind;
  text: string;
}

/** A station that lost more than this share of its austenite before the quench stays soft there. */
const KEPT_MIN01 = 0.8;
/** A station counts as austenitized this heat from this much austenite. */
const AUSTENITIZED01 = 0.5;
/** A piece that went in at least this hot (K) was meant to harden, even if its austenite is gone. */
const HOT_ENTRY_K = 900;
/** Sections differing by more than this ratio make a thick end. */
const THICK_RATIO = 1.5;
/** Martensite keeps forming as the steel falls below Ms: the verdict waits until the hottest is this far below. */
export const SETTLE_K = 60;
/** From this hardness the steel reads as hard. */
const HARD_HRC = 50;

export const COOLED_REMARK = 'Part of the blade had cooled below critical heat before it went in — it stays soft there. Quench straight from the fire.';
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

/**
 * The quench's memory of the piece going in. `area` is each station's cross-section (m²); the thinnest is the
 * smallest, the one nearest the free end on a tie (it cools first). `freeEndLast`: the free end is the last station.
 */
export function quenchEntry(s: QuenchStations, area: ArrayLike<number>, span: StationSpan, freeEndLast = true): QuenchEntry {
  let hardening = false, kept = 1, thinnest = -1, minArea = Infinity, maxArea = 0;
  for (let k = span.first; k <= span.last; k++) {
    const i = freeEndLast ? k : span.first + span.last - k;
    const a = s.austenite[i]!, peak = s.peakAustenite[i]!;
    if (a >= AUSTENITIZED01 || s.surfaceK[i]! >= HOT_ENTRY_K) hardening = true;
    if (peak >= AUSTENITIZED01) {
      kept = Math.min(kept, a / peak);
      if (a / peak < KEPT_MIN01) hardening = true;
    }
    if (area[i]! <= minArea) {
      minArea = area[i]!;
      thinnest = i;
    }
    maxArea = Math.max(maxArea, area[i]!);
  }
  return {
    hardening,
    keptAustenite01: kept,
    thinnestK: s.surfaceK[thinnest]!,
    thinnestAustenite01: s.austenite[thinnest]!,
    thickEnd: maxArea > THICK_RATIO * minArea,
  };
}

/** The stations under the quench, read now: the hottest surface and the hardest station. */
export function quenchNow(s: Pick<QuenchStations, 'surfaceK'> & { hardnessHRC: ArrayLike<number> }, span: StationSpan): QuenchNow {
  let hottestK = -Infinity, hardestHRC = -Infinity;
  for (let i = span.first; i <= span.last; i++) {
    hottestK = Math.max(hottestK, s.surfaceK[i]!);
    hardestHRC = Math.max(hardestHRC, s.hardnessHRC[i]!);
  }
  return { hottestK, hardestHRC };
}

/** Part of what went in had already turned from austenite before the quench, so it cannot harden. */
const cooledBefore = (entry: QuenchEntry, steel: SteelPoints) =>
  entry.keptAustenite01 < KEPT_MIN01 || (entry.thinnestK < steel.ac1K && entry.thinnestAustenite01 < AUSTENITIZED01);

/**
 * What the smith is told about a quench, or null for nothing (yet):
 * - "Part of the blade had cooled below critical heat before it went in": from the moment it goes in;
 * - "The thick end is still above the hardening point — leave it in": until the hottest station under the quench
 *   passes Ms (a thin blade gets there in seconds, 24 mm stock takes half a minute in the oil);
 * - "Hard: about N HRC at the edge": once the hottest is `SETTLE_K` below Ms, so the number is nearly final.
 * A quench that was never going to harden (a cold dip after tempering) says nothing.
 */
export function quenchVerdict(entry: QuenchEntry, now: QuenchNow, steel: SteelPoints): QuenchVerdict | null {
  if (!entry.hardening) return null;
  if (cooledBefore(entry, steel)) return { kind: 'cooled', text: COOLED_REMARK };
  if (now.hottestK > steel.msK) return { kind: 'leaveIn', text: entry.thickEnd ? LEAVE_IN_REMARK : LEAVE_IN_EVEN_REMARK };
  if (now.hottestK > steel.msK - SETTLE_K) return null;
  const hrc = Math.round(now.hardestHRC);
  return {
    kind: 'hard',
    text: hrc >= HARD_HRC ? `Hard: about ${hrc} HRC at the edge.` : `Only partly hardened: about ${hrc} HRC at its hardest.`,
  };
}

/** The tub and oil pot prompts' tail: the hottest station's heat. */
export const quenchHeatTail = (hottestK: number): string => `hottest ${roundedC(hottestK)} °C`;
