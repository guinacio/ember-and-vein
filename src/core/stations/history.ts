/**
 * What happens to the bar in the forge during a Journey: its record (docs/06 §4.1), the happenings the ledger hears, and
 * the iron that comes off it. Free forge has none of this. Effects report here after they are applied, and `watch` reads
 * the heat once a frame; nothing here changes a rule or a result.
 */
import { TOOL_PATTERNS } from '../../contracts/billet';
import type { HeapItem, ItemId, ItemStore, NewItem, PieceAtRest, PieceItem, PieceRecord, Where } from '../../contracts/item';
import type { Happening } from '../../contracts/journey';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect } from '../../contracts/station';
import type { PieceLocation, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { fit } from '../../forge/patterns';
import { sever } from '../../forge/sever';
import type { CoreEffect } from './station';
import type { BreakLook } from '../../game/breaking';
import { remapHoles } from '../../game/holes';
import { remapFinish } from '../workpiece';

type OffcutEffect = Extract<StationEffect, { type: 'offcut' }>;

/** A piece this long is a bar like any other; shorter, a part or scrap (docs/04 §8.5). */
export const BAR_LEAST_M = 0.1;
/** A short end this near the guide it was forged to is the part the guide names. */
export const PART_FIT = 0.5;
/** The record's hottest heat moves in steps of this (K), so a bar in the fire does not rewrite its item every frame. */
const HEAT_STEP_K = 10;
/** Tempering begins at the first straw (K). */
const TEMPER_FROM_K = 450;
/** Nothing more has cooled for this long: a second and a half of the worker's ticks. */
const STILL_TICKS = 30;
/** Steel this hot goes into a bath to be hardened, not rinsed (K). */
const QUENCH_FROM_K = 1000;
/** Cooled through: the bath has done what it will (K). */
const QUENCHED_K = 420;
/** The hardest station of a hardened piece is at least this (HRC). */
const HARD_HRC = 45;
const IRON_KG_M3 = 7850;

export interface HistoryPorts {
  items: ItemStore;
  live(): ItemId | null;
  piece(): Readonly<Workpiece>;
  location(): PieceLocation;
  snapshot(): SimSnapshot | null;
  hoursNow(): number;
  lit(): boolean;
  /** Where what falls lands: beside the smith. */
  floor(): Extract<Where, { at: 'floor' }>['pose'];
  happen(what: Happening): void;
}

export interface History {
  /** An effect was applied. */
  did(effect: CoreEffect): void;
  /** The bar broke of itself. Before the `offcut` it leaves. */
  tore(look: BreakLook, tempK: number): void;
  /** What falls off becomes an item. Before the `remove` that shortens the bar. */
  keep(offcut: OffcutEffect): void;
  /** Once a frame. */
  watch(): void;
  /** Another bar, or none. */
  reset(): void;
}

/** The end that comes off at `atM`, as a piece of its own, and the station each of its stations came from. */
export function endPiece(piece: Readonly<Workpiece>, atM: number, end: 'tang' | 'tip'): { piece: Workpiece; source: Uint8Array } | null {
  const out = sever(piece.shape, atM, end);
  if ('blocked' in out) return null;
  const { shape, source } = out;
  const { holes, eyes, ...rest } = piece;
  return {
    source,
    piece: {
      ...structuredClone(rest), shape,
      surface: { finish: remapFinish(piece.surface.finish, source) },
      grip: { end: 'tang', fromEndM: 0 },
      status: { ...piece.status, finished: false },
      ...(holes?.length ? { holes: remapHoles(holes, piece.shape, shape, source) } : {}),
      ...(eyes?.length ? { eyes: structuredClone(remapEyes(eyes, source)) } : {}),
    },
  };
}

/** Eyes whose station came along, at the first station that holds it. */
export function remapEyes<E extends { station: number }>(eyes: readonly E[], source: Uint8Array): E[] {
  return eyes.flatMap((eye) => {
    const first = source.indexOf(eye.station), last = source.lastIndexOf(eye.station);
    return first < 0 ? [] : [{ ...eye, station: Math.round((first + last) / 2) }];
  });
}

/** Heat and structure of a bar, or of the stations `source` picks from it, as its item keeps them. */
export function atRest(snapshot: SimSnapshot, atH: number, source?: Uint8Array): PieceAtRest {
  const pick = (values: Float32Array) => (source ? Float32Array.from(source, (i) => values[i]!) : values);
  const { surfaceK, coreK, scale01, workHardening, crack, burn, phases } = snapshot;
  return {
    atH,
    bar: {
      surfaceK: pick(surfaceK), coreK: pick(coreK), scale01: pick(scale01), workHardening: pick(workHardening),
      crack: pick(crack), burn: pick(burn),
    },
    phases: Object.fromEntries(Object.entries(phases).map(([key, values]) => [key, pick(values as Float32Array)])) as unknown as SimSnapshot['phases'],
  };
}

export function createHistory({ items, live, piece, location, snapshot, hoursNow, lit, floor, happen }: HistoryPorts): History {
  /** A quench under way: which stations went in hot, how many are cold, and since which tick no more of them are. */
  let quench: { in: 'water' | 'oil'; crackedBefore: boolean; hot: number[]; cold: number; sinceTick: number } | null = null;
  /** Something fell off: the live item's own mass has to follow once the bar is shorter. */
  let shortened = false;
  /** It is about to fall off because the bar broke, not because it was cut. */
  let broken = false;
  /** The dressing of this visit to the bench is counted. */
  let dressed = false;
  /** The ledger has heard of the last temper, and of the finish. */
  let told = true;
  let finishedBefore = false;

  const isTool = (guide: Workpiece['guide']): guide is NonNullable<Workpiece['guide']> =>
    guide !== null && (TOOL_PATTERNS as readonly string[]).includes(guide);
  const item = (): PieceItem | null => {
    const id = live();
    const found = id === null ? undefined : items.get(id);
    return found?.kind === 'piece' ? found : null;
  };
  const record = (change: (now: Readonly<PieceRecord>) => Partial<PieceRecord>) => {
    const bar = item();
    if (bar) items.change(bar.id, { record: { ...bar.record, ...change(bar.record) } });
  };
  const hottest = (now: SimSnapshot) => now.surfaceK.reduce((a, b) => Math.max(a, b), 0);
  /** The quench has done what it will, or the bar came out of it: what it did goes into the record, if it cooled any of it. */
  const ended = (now: SimSnapshot, bar: PieceItem, out: boolean): void => {
    if (!quench) return;
    const cold = quench.hot.filter((i) => now.surfaceK[i]! < QUENCHED_K).length;
    if (cold !== quench.cold) Object.assign(quench, { cold, sinceTick: now.tick });
    if (!out && (cold === 0 || now.tick - quench.sinceTick < STILL_TICKS)) return;
    const { in: medium, crackedBefore, hot } = quench;
    quench = null;
    if (cold === 0) return;
    told = false;
    record(({ quenches }) => ({ quenches: [...quenches, medium], temperedK: undefined }));
    const hard = hot.some((i) => now.hardnessHRC[i]! >= HARD_HRC);
    happen({ type: 'quenched', item: bar.id, in: medium, cracked: !crackedBefore && cracked(now), hard });
  };
  /** The hottest of what is hard: the tong end may still glow while the edge tempers. */
  const temperK = (now: SimSnapshot) => now.surfaceK.reduce((most, k, i) => (now.phases.martensite[i]! > 0.2 ? Math.max(most, k) : most), 0);
  const cracked = (now: SimSnapshot) => now.crack.some((c) => c >= 0.3);

  return {
    did(effect) {
      const bar = item();
      if (!bar) return;
      const now = snapshot();
      switch (effect.type) {
        case 'toolBlow':
          record(({ blows }) => ({ blows: blows + 1 }));
          break;
        case 'strike':
          if (effect.blow.energyJ > 0) record(({ blows }) => ({ blows: blows + 1 }));
          break;
        case 'remove':
          if (shortened) {
            shortened = false;
            const kept = items.change(bar.id, { piece: structuredClone(piece()) as Workpiece }, 'forge');
            if (!kept.ok) console.error(`The bar kept its old weight: ${kept.why}`);
          } else if (!dressed && (location() === 'grindstone' || location() === 'vise')) {
            dressed = true;
            record(({ dressings }) => ({ dressings: dressings + 1 }));
          }
          break;
        case 'move':
          if (effect.to === 'hearth' && lit()) record(({ heats }) => ({ heats: heats + 1 }));
          if ((effect.to === 'tub' || effect.to === 'oil') && now && hottest(now) > QUENCH_FROM_K) {
            const hot = [...now.surfaceK.keys()].filter((i) => now.surfaceK[i]! > QUENCH_FROM_K);
            quench = { in: effect.to === 'tub' ? 'water' : 'oil', crackedBefore: cracked(now), hot, cold: 0, sinceTick: now.tick };
          } else if (now) ended(now, bar, true);
          if (effect.to === 'held' && now && bar.record.temperedK !== undefined && !told) {
            told = true;
            happen({ type: 'tempered', item: bar.id, peakK: bar.record.temperedK });
          }
          break;
        case 'enter':
          dressed = false;
          break;
        case 'status':
          if (effect.patch.finished && !finishedBefore) {
            const guide = piece().guide;
            if (isTool(guide)) items.change(bar.id, { name: guide });
            happen({ type: 'finished', item: bar.id });
          }
          finishedBefore = piece().status.finished;
          break;
      }
    },
    tore(look, tempK) {
      const bar = item();
      broken = true;
      if (bar) happen({ type: 'tore', item: bar.id, tempK, look });
    },
    keep(offcut) {
      const bar = item(), now = snapshot();
      if (!bar || !now) return;
      if (!broken) happen({ type: 'parted', item: bar.id });
      broken = false;
      shortened = true;
      const off = endPiece(piece(), offcut.atM, offcut.end);
      const made = offcut.lengthM * offcut.areaM2 * IRON_KG_M3;
      const { composition, origin, guide } = piece();
      const where = { at: 'floor', place: 'smithy', pose: floor() } as const;
      const name = offcut.lengthM >= BAR_LEAST_M ? 'Bar' : off && isTool(guide) && fit(off.piece.shape, guide) >= PART_FIT ? guide : null;
      const next: NewItem = off && name
        ? {
          kind: 'piece', name, piece: off.piece, rest: atRest(now, hoursNow(), off.source), where,
          record: { blows: bar.record.blows, heats: bar.record.heats, hottestK: bar.record.hottestK, quenches: [], dressings: 0, uses: {} },
        }
        : {
          kind: 'heap', stuff: 'scrap', massKg: off ? forge.volumeM3(off.piece.shape) * IRON_KG_M3 : made, where,
          ...(composition ? { iron: { ...composition } } : {}), ...(origin ? { origin: { ...origin } } : {}),
        } satisfies Omit<HeapItem, 'id'>;
      const put = items.add(next, 'forge');
      if (!put.ok) console.error(`An offcut was lost: ${put.why}`);
    },
    watch() {
      const bar = item(), now = snapshot();
      if (!bar || !now) return;
      const hotK = hottest(now);
      if (hotK >= bar.record.hottestK + HEAT_STEP_K) record(() => ({ hottestK: hotK }));
      ended(now, bar, false);
      const atK = temperK(now);
      const { quenches, temperedK = 0 } = item()!.record;
      if (!quench && quenches.length > 0 && atK >= Math.max(TEMPER_FROM_K, temperedK + HEAT_STEP_K)) record(() => ({ temperedK: atK }));
    },
    reset() {
      quench = null;
      shortened = broken = dressed = false;
      told = item()?.record.temperedK !== undefined;
      finishedBefore = piece().status.finished;
    },
  };
}
