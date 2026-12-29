/** What a Journey remembers of a bar and keeps of what comes off it, told by the effects and the heat alone. */
import { describe, expect, it } from 'vitest';
import type { PieceItem, PieceRecord } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import type { SimSnapshot } from '../src/contracts/sim';
import type { PieceLocation } from '../src/contracts/workpiece';
import { createHistory, endPiece } from '../src/core/stations/history';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { createItemStore } from '../src/game/items/store';
import { createSimCore } from '../src/sim/simCore';

function smithy() {
  const items = createItemStore({ volumeM3: forge.volumeM3 });
  const piece = { ...newPiece('highCarbon'), guide: 'Drill' as const };
  const sim = createSimCore();
  sim.handle({ type: 'reset', geometry: forge.summarize(piece.shape), carbonPct: 0.8 });
  let now: SimSnapshot = sim.snapshot();
  const { surfaceK, coreK, scale01, workHardening, crack, burn } = now;
  const record: PieceRecord = { blows: 0, heats: 0, hottestK: 293, quenches: [], dressings: 0, uses: {} };
  const added = items.add({ kind: 'piece', name: 'Bar', piece, record, rest: { atH: 6, bar: { surfaceK, coreK, scale01, workHardening, crack, burn } }, where: { at: 'live' } }, 'salvage');
  if (!added.ok) throw new Error(added.why);
  const heard: Happening[] = [];
  let location: PieceLocation = 'held';
  const history = createHistory({
    items, live: () => added.id, piece: () => piece, location: () => location, snapshot: () => now, hoursNow: () => 6, lit: () => true,
    floor: () => ({ x: 0, y: 0, z: 0, yaw: 0 }), happen: (what) => void heard.push(what),
  });
  history.reset();
  const set = (values: Partial<Record<'surfaceK' | 'hardnessHRC' | 'martensite', number>>, from = 0) => {
    now = structuredClone(now);
    now.tick += 40;
    for (let i = from; i < now.surfaceK.length; i++) {
      if (values.surfaceK) now.surfaceK[i] = values.surfaceK;
      if (values.hardnessHRC) now.hardnessHRC[i] = values.hardnessHRC;
      if (values.martensite !== undefined) now.phases.martensite[i] = values.martensite;
    }
    history.watch();
  };
  return {
    items, piece, heard, history, set,
    record: () => (items.get(added.id) as PieceItem).record, item: () => items.get(added.id) as PieceItem,
    go(to: PieceLocation) {
      location = to;
      history.did({ type: 'move', to });
    },
  };
}

it('hardened and tempered: the tempering counts what is hard, not the end in the tongs that still glows', () => {
  const s = smithy();
  s.go('hearth');
  s.set({ surfaceK: 1100 });
  s.go('held');
  s.go('oil');
  s.set({ surfaceK: 320, hardnessHRC: 63, martensite: 0.9 }, 30);
  s.set({});
  expect(s.heard).toEqual([{ type: 'quenched', item: 1, in: 'oil', cracked: false, came: 'hard' }]);
  expect(s.record()).toMatchObject({ heats: 1, quenches: ['oil'], hottestK: 1100 });
  expect(s.record().temperedK).toBeUndefined();
  s.go('held');
  s.go('plate');
  s.set({ surfaceK: 505 }, 30);
  s.go('held');
  expect(s.record().temperedK).toBe(505);
  expect(s.heard.at(-1)).toEqual({ type: 'tempered', item: 1, peakK: 505 });
  // Taken up again, it is not news.
  s.go('plate');
  s.go('held');
  expect(s.heard).toHaveLength(2);
});

it('a hot bar dipped and lifted at once is no quench', () => {
  const s = smithy();
  s.set({ surfaceK: 1200 });
  s.go('tub');
  s.go('held');
  expect(s.heard).toEqual([]);
  expect(s.record().quenches).toEqual([]);
});

it('finishing says it is finished, and does not call untouched stock a drill', () => {
  const s = smithy();
  s.piece.status.finished = true;
  s.history.did({ type: 'status', patch: { finished: true } });
  expect(s.item().name).toBe('Bar');
  expect(s.heard).toEqual([{ type: 'finished', item: 1 }]);
});

describe('an end that comes off', () => {
  it('is a piece with its own heat, faces and holes, and no metal is lost between the two', () => {
    const piece = newPiece();
    piece.holes = [{ station: 40, along01: 0.5, axisRad: 0, acrossM: 0, diameterM: 0.005, depthM: 0.01 }];
    piece.eyes = [{ station: 10, along01: 0.5, axisRad: 0, acrossM: 0, lengthM: 0.03, widthM: 0.02, depth01: 1 }];
    const tip = endPiece(piece, 0.18, 'tip')!, tang = endPiece(piece, 0.18, 'tang')!;
    expect(forge.volumeM3(tip.piece.shape) + forge.volumeM3(tang.piece.shape)).toBeCloseTo(forge.volumeM3(piece.shape), 10);
    expect(tip.piece.holes).toHaveLength(1);
    expect(tip.piece.eyes ?? []).toHaveLength(0);
    expect(tang.piece.holes ?? []).toHaveLength(0);
    expect(tang.piece.eyes).toHaveLength(1);
  });
});
