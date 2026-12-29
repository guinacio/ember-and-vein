/** What a Journey says of a finished bar, and keeps of what comes off it. What heat did to it: `anvil-heat-record.test.ts`. */
import { describe, expect, it } from 'vitest';
import type { PieceItem, PieceRecord } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import { atRest, createHistory, endPiece } from '../src/core/stations/history';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { createItemStore } from '../src/game/items/store';
import { createSimCore } from '../src/sim/simCore';

it('finishing says it is finished, and does not call untouched stock a drill', () => {
  const items = createItemStore({ volumeM3: forge.volumeM3 });
  const piece = { ...newPiece('highCarbon'), guide: 'Drill' as const };
  const record: PieceRecord = { blows: 0, heats: 0, hottestK: 293, quenches: [], dressings: 0, uses: {} };
  const added = items.add({ kind: 'piece', name: 'Bar', piece, record, rest: atRest(createSimCore().snapshot(), 6), where: { at: 'live' } }, 'salvage');
  if (!added.ok) throw new Error(added.why);
  const heard: Happening[] = [];
  const history = createHistory({
    items, live: () => added.id, piece: () => piece, location: () => 'anvil', snapshot: () => null, hoursNow: () => 6, lit: () => true,
    floor: () => ({ x: 0, y: 0, z: 0, yaw: 0 }), happen: (what) => void heard.push(what),
  });
  history.reset();
  piece.status.finished = true;
  history.did({ type: 'status', patch: { finished: true } });
  expect((items.get(added.id) as PieceItem).name).toBe('Bar');
  expect(heard).toEqual([{ type: 'finished', item: 1 }]);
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
