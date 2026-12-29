/**
 * What happens to the bar in the forge during a Journey: its record (docs/06 §4.1), the happenings the ledger hears, and
 * the iron that comes off it. Free forge has none of this. Effects report here after they are applied, and `watch` reads
 * the heat once a frame (`heatRecord.ts`); nothing here changes a rule or a result.
 */
import type { HeapItem, ItemId, ItemStore, NewItem, PieceAtRest, PieceItem, PieceRecord, Where } from '../../contracts/item';
import type { Happening } from '../../contracts/journey';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect } from '../../contracts/station';
import type { PieceLocation, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { sever } from '../../forge/sever';
import type { CoreEffect } from './station';
import { scalesOver, type BreakLook } from '../../game/breaking';
import { remapHoles } from '../../game/holes';
import { remapEyes } from '../../game/pieceFacts';
import { remapFinish } from '../workpiece';
import { createHeatRecord } from './heatRecord';
import { partedNames } from './partedNames';

type OffcutEffect = Extract<StationEffect, { type: 'offcut' }>;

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
      ...(eyes?.length ? { eyes: remapEyes(eyes, piece.shape, shape, source) } : {}),
    },
  };
}

/** Heat and structure of a bar, or of the stations `source` picks from it, as its item keeps them. */
export function atRest(of: Readonly<PieceAtRest['bar'] & Pick<PieceAtRest, 'phases'>>, atH: number, source?: Uint8Array): PieceAtRest {
  const pick = (values: Float32Array) => (source ? Float32Array.from(source, (i) => values[i]!) : values);
  const { surfaceK, coreK, scale01, workHardening, crack, burn, phases } = of;
  return {
    atH,
    bar: {
      surfaceK: pick(surfaceK), coreK: pick(coreK), scale01: pick(scale01), workHardening: pick(workHardening),
      crack: pick(crack), burn: pick(burn),
    },
    ...(phases ? { phases: Object.fromEntries(Object.entries(phases).map(([key, values]) => [key, pick(values as Float32Array)])) as unknown as SimSnapshot['phases'] } : {}),
  };
}

export function createHistory({ items, live, piece, location, snapshot, hoursNow, lit, floor, happen }: HistoryPorts): History {
  /** Something fell off: the live item's own mass has to follow once the bar is shorter. */
  let shortened = false;
  /** It is about to fall off because the bar broke, not because it was cut. */
  let broken: BreakLook | null = null;
  /** The dressing of this visit to the bench is counted. */
  let dressed = false;
  /** The ledger has heard of the finish. */
  let finishedBefore = false;

  const item = (): PieceItem | null => {
    const id = live();
    const found = id === null ? undefined : items.get(id);
    return found?.kind === 'piece' ? found : null;
  };
  const record = (change: (now: Readonly<PieceRecord>) => Partial<PieceRecord>) => {
    const bar = item();
    if (bar) items.change(bar.id, { record: { ...bar.record, ...change(bar.record) } });
  };
  const heat = createHeatRecord({ item, record, piece, location, snapshot, happen });

  return {
    did(effect) {
      const bar = item();
      if (!bar) return;
      switch (effect.type) {
        case 'toolBlow':
          record(({ blows }) => ({ blows: blows + 1 }));
          break;
        case 'strike':
          if (effect.blow.energyJ > 0) record(({ blows }) => ({ blows: blows + 1 }));
          break;
        case 'remove':
          heat.cut(effect.source);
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
          heat.moved();
          break;
        case 'enter':
          dressed = false;
          break;
        case 'status':
          if (effect.patch.finished && !finishedBefore) happen({ type: 'finished', item: bar.id });
          finishedBefore = piece().status.finished;
          break;
      }
    },
    tore(look, tempK) {
      const bar = item();
      broken = look;
      if (bar) happen({ type: 'tore', item: bar.id, tempK, look });
    },
    keep(offcut) {
      const bar = item(), now = snapshot();
      if (!bar || !now) return;
      if (!broken) happen({ type: 'parted', item: bar.id });
      const off = endPiece(piece(), offcut.atM, offcut.end);
      // This half as the other (`breaks.ts`).
      if (off && broken && scalesOver(broken)) delete off.piece.shape[offcut.end === 'tip' ? 'trimmedTang' : 'trimmed'];
      const names = partedNames(piece(), { ...offcut, broke: broken !== null });
      broken = null;
      shortened = true;
      if (names.stays) items.change(bar.id, { name: names.stays });
      const made = offcut.lengthM * offcut.areaM2 * IRON_KG_M3;
      const { composition, origin } = piece();
      const where = { at: 'floor', place: 'smithy', pose: floor() } as const;
      const next: NewItem = off && names.falls
        ? {
          kind: 'piece', name: names.falls, piece: off.piece, rest: atRest(now, hoursNow(), off.source), where,
          record: { blows: bar.record.blows, heats: bar.record.heats, hottestK: bar.record.hottestK, quenches: [], dressings: 0, uses: {} },
        }
        : {
          kind: 'heap', stuff: 'scrap', massKg: off ? forge.volumeM3(off.piece.shape) * IRON_KG_M3 : made, where,
          ...(composition ? { iron: { ...composition } } : {}), ...(origin ? { origin: { ...origin } } : {}),
        } satisfies Omit<HeapItem, 'id'>;
      const put = items.add(next, 'forge');
      if (!put.ok) console.error(`An offcut was lost: ${put.why}`);
    },
    watch: heat.watch,
    reset() {
      heat.reset();
      shortened = dressed = false;
      broken = null;
      finishedBefore = piece().status.finished;
    },
  };
}
