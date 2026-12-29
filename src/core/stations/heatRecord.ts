/**
 * What heat did to the bar during a Journey, for its record and the ledger (docs/06 §4.1): the hottest it was, what it was
 * quenched in and how it came out, and the temper after. Read once a frame from the heat core's own stations; nothing here
 * changes a rule or a result.
 *
 * What is under way is found again from the bar's structure after a reload, so neither a quench nor a temper is lost by it
 * or told twice.
 */
import { BILLET } from '../../contracts/constants';
import type { ItemId, PieceItem, PieceRecord } from '../../contracts/item';
import type { Happening } from '../../contracts/journey';
import type { SimSnapshot } from '../../contracts/sim';
import type { PieceLocation, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { cameOut, LIVE_AUSTENITE01, partWentSoft, quenchEntry, quenchNow, type QuenchEntry } from '../../game/quench';
import { followTemper, HARD_FROM01, heatedThrough, temperedAtK, workingEnd } from '../../game/tempering';
import { carbonOf } from '../workpiece';
import { quenchedStations, steelPoints } from './roam';

/** The record's heats move in steps of this (K), so a bar in the fire does not rewrite its item every frame. */
const HEAT_STEP_K = 10;
/** Tempering begins at the first straw (K). */
const TEMPER_FROM_K = 450;
/** Nothing more has cooled, or warmed, for this long: a second and a half of the worker's ticks. */
const STILL_TICKS = 30;
/** Cooled through: the bath has done what it will (K). */
const QUENCHED_K = 420;
/** The working end still warms while it gains this much (K) in `STILL_TICKS`. */
const WARMING_K = 0.2;
/** Where a bar is heated on purpose: a temper is not over while it lies there. */
const HEATS: ReadonlySet<PieceLocation> = new Set(['hearth', 'plate']);
const BATHS: Partial<Record<PieceLocation, 'water' | 'oil'>> = { tub: 'water', oil: 'oil' };

export interface HeatRecordPorts {
  /** The live bar's item, and a change to its record. */
  item(): PieceItem | null;
  record(change: (now: Readonly<PieceRecord>) => Partial<PieceRecord>): void;
  piece(): Readonly<Workpiece>;
  location(): PieceLocation;
  snapshot(): SimSnapshot | null;
  happen(what: Happening): void;
}

export interface HeatRecord {
  /** The bar was put somewhere else. */
  moved(): void;
  /** It lost some of its length: each station's old one. */
  cut(source: Uint8Array): void;
  /** Once a frame. */
  watch(): void;
  /** Another bar, or none; or the game is taken up again. */
  reset(): void;
}

const UNTEMPERED: Partial<PieceRecord> = { temperedK: undefined, temperFilm01: undefined };
const cracked = (now: SimSnapshot) => now.crack.some((c) => c >= 0.3);

export function createHeatRecord({ item, record, piece, location, snapshot, happen }: HeatRecordPorts): HeatRecord {
  /** A quench under way: which stations went in to be hardened, how many are cold, and since which tick no more of them are. */
  let quench: { in: 'water' | 'oil'; crackedBefore: boolean; hot: number[]; entry: QuenchEntry; cold: number; sinceTick: number } | null = null;
  /** The bar has been looked at since it went into the bath it is in; and it has not been moved since the reset. */
  let looked = false, unmoved = true;
  /** Per station, the highest heat its hard steel has come back to since the last quench. */
  let highK = new Float32Array(BILLET.stations);
  /** A temper the ledger has not heard of: whose, how hot, and since which tick it gets no hotter. */
  let owed: { item: ItemId; peakK: number; sinceTick: number } | null = null;
  /** The ledger has heard of a temper since the last quench. */
  let told = false;

  /** The outermost station of the end that works. */
  const freeEnd = (): number => (piece().grip.end === 'tang' ? BILLET.stations - 1 : 0);
  /** The film on the very edge. */
  const filmOn = (now: SimSnapshot): number => now.oxide01[freeEnd()]!;

  const tell = () => {
    if (!owed) return;
    happen({ type: 'tempered', item: owed.item, peakK: owed.peakK });
    owed = null;
    told = true;
  };

  /** The bar is seen in the bath for the first time: what still holds austenite is being quenched. */
  const opened = (now: SimSnapshot, bar: PieceItem, medium: 'water' | 'oil'): void => {
    const { austenite, martensite } = now.phases, free = freeEnd();
    const hot = [...austenite.keys()].filter((i) => austenite[i]! >= LIVE_AUSTENITE01);
    if (hot.length === 0) return;
    // The end that works is hard already, and goes in to stop its temper: what glows behind it makes no new quench of it.
    // Taken up again in the bath, only a temper in the record says so: without one it is the quench itself, part way through.
    const hard = martensite[free]! > HARD_FROM01 && austenite[free]! < LIVE_AUSTENITE01;
    if (hard && (!unmoved || bar.record.temperedK !== undefined)) return;
    // Taken up again with its free end cold and this quench in the record: what still glows is the end over the bath.
    if (unmoved && bar.record.quenches.at(-1) === medium && now.surfaceK[free]! < QUENCHED_K) return;
    const entry = quenchEntry({ surfaceK: now.surfaceK, ...now.phases }, forge.summarize(piece().shape).area,
      { first: hot[0]!, last: hot.at(-1)! }, steelPoints(carbonOf(piece())), unmoved);
    quench = { in: medium, crackedBefore: cracked(now), hot, entry, cold: 0, sinceTick: now.tick };
  };

  /** The quench has done what it will, or the bar came out of it: what it did goes into the record, if it did anything. */
  const ended = (now: SimSnapshot, bar: PieceItem, out: boolean): void => {
    if (!quench) return;
    // Lifted out early, steel that has begun to harden finishes in the air.
    const cold = quench.hot.filter((i) => now.surfaceK[i]! < QUENCHED_K || (out && now.phases.martensite[i]! > HARD_FROM01));
    if (cold.length !== quench.cold) Object.assign(quench, { cold: cold.length, sinceTick: now.tick });
    if (!out && (cold.length === 0 || now.tick - quench.sinceTick < STILL_TICKS)) return;
    const { in: medium, crackedBefore, entry } = quench;
    quench = null;
    if (cold.length === 0) return;
    tell();
    told = false;
    highK.fill(0);
    record(({ quenches }) => ({ quenches: [...quenches, medium], ...UNTEMPERED }));
    // The reading behind the verdict on the screen, over what this quench cooled.
    const carbonPct = carbonOf(piece());
    const came = quenchNow(quenchedStations(now, carbonPct, location()), piece().shape.ds,
      { first: cold[0]!, last: cold.at(-1)! }, entry, steelPoints(carbonPct));
    happen({
      type: 'quenched', item: bar.id, in: medium, cracked: !crackedBefore && cracked(now),
      came: cameOut(came.settledHRC, partWentSoft(came)),
    });
  };

  /** Follows a temper: into the record as it gets hotter, and to the ledger once it is over. Nothing tempers in a bath. */
  const tempered = (now: SimSnapshot, bar: PieceItem): void => {
    const { shape, grip } = piece(), { quenches, temperedK = 0 } = bar.record;
    if (quenches.length > 0 && !BATHS[location()]) {
      const { surfaceK, phases: { austenite, martensite, msLowK } } = now;
      const end = workingEnd(shape.ds, grip.end === 'tang' ? 'tip' : 'tang'), edge = freeEnd();
      // By its very edge: after a shallow dip the glow behind the hard end comes nearer than the end is long.
      if (heatedThrough(austenite, { first: edge, last: edge })) {
        owed = null;
        if (temperedK > 0) record(() => UNTEMPERED);
        return;
      }
      followTemper(highK, { surfaceK, martensite, msLowK });
      const atK = temperedAtK(highK, martensite, end);
      const hotter = atK >= Math.max(TEMPER_FROM_K, temperedK + HEAT_STEP_K);
      if (hotter) record(() => ({ temperedK: atK, temperFilm01: filmOn(now) }));
      if (!told && (owed ? atK > owed.peakK + WARMING_K : hotter)) owed = { item: bar.id, peakK: atK, sinceTick: now.tick };
    }
    if (!owed || HEATS.has(location()) || now.tick - owed.sinceTick < STILL_TICKS) return;
    const { peakK } = owed;
    record(() => ({ temperedK: Math.max(temperedK, peakK), temperFilm01: filmOn(now) }));
    tell();
  };

  return {
    moved() {
      // Deeper into the bath it is in already.
      if (looked && BATHS[location()]) return;
      const bar = item(), now = snapshot();
      if (bar && now) ended(now, bar, true);
      looked = unmoved = false;
    },
    cut: (source) => void (highK = Float32Array.from(source, (i) => highK[i]!)),
    watch() {
      const bar = item(), now = snapshot();
      // Put down before it was told.
      if (owed && owed.item !== bar?.id) tell();
      if (!bar || !now) return;
      const hotK = now.surfaceK.reduce((a, b) => Math.max(a, b), 0);
      if (hotK >= bar.record.hottestK + HEAT_STEP_K) record(() => ({ hottestK: hotK }));
      const medium = BATHS[location()];
      if (medium && !looked) opened(now, bar, medium);
      looked = medium !== undefined;
      ended(now, bar, false);
      tempered(now, item()!);
    },
    reset() {
      tell();
      quench = null;
      looked = told = false;
      unmoved = true;
      highK.fill(0);
      // A temper under way when the game was left has not been told.
      const bar = item(), temperedK = bar?.record.temperedK;
      if (bar && temperedK !== undefined && HEATS.has(location())) owed = { item: bar.id, peakK: temperedK, sinceTick: 0 };
    },
  };
}
