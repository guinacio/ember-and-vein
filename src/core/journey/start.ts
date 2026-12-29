/** What lies about when a Journey begins (docs/05 §1.1): so far only what the first digging and forging need. */
import { TEMP_K, BILLET } from '../../contracts/constants';
import type { MassSource, NewItem, PieceAtRest, PieceRecord, Where } from '../../contracts/item';
import { DAY } from '../../contracts/journey';
import type { Handle } from '../../contracts/tool';
import { forge } from '../../forge';
import { newPiece } from '../workpiece';

const N = BILLET.stations;

/** A bar that has lain here for years. */
function cold(): PieceAtRest {
  const all = (value: number) => new Float32Array(N).fill(value);
  return {
    atH: DAY.startH,
    bar: { surfaceK: all(TEMP_K.ambient), coreK: all(TEMP_K.ambient), scale01: all(0.6), workHardening: all(0), crack: all(0), burn: all(0) },
  };
}

function piece(name: string, lengthM: number, thickM: number, where: Where, handle?: Handle): NewItem {
  const record: PieceRecord = { blows: 0, heats: 0, hottestK: TEMP_K.ambient, quenches: [], dressings: 0, uses: {} };
  const shape = forge.createStock({ lengthM, widthM: thickM, thicknessM: thickM });
  return { kind: 'piece', name, piece: { ...newPiece(), shape }, rest: cold(), record, where, ...(handle ? { handle } : {}) };
}

const floor = (x: number, z: number, yaw = 0): Where => ({ at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw } });
const thing = (name: string, where: Where): NewItem => ({ kind: 'thing', thing: name, where });

export function startingItems(): { item: NewItem; from: MassSource }[] {
  const salvage: NewItem[] = [
    piece('Pick', 0.4, 0.026, floor(0.35, 1.2, 0.6), { wood: 'ash', moisture01: 0.12, kind: 'eye', loose01: 0.2 }),
    piece('Bar', 0.3, 0.024, { at: 'holder', holder: 'rack', slot: 0 }),
    piece('Bar', 0.26, 0.024, { at: 'holder', holder: 'rack', slot: 1 }),
    thing('sledge', floor(0.5, 1.6)),
    thing('pryBar', floor(0.5, 1.85)),
    thing('lamp', floor(0.75, 1.3)),
  ];
  const yard: NewItem[] = [
    { kind: 'heap', stuff: 'cordwood', massKg: 300, where: floor(-1.5, 4.5) },
    { kind: 'heap', stuff: 'charcoal', massKg: 30, where: floor(-0.2, 4) },
  ];
  return [...salvage.map((item) => ({ item, from: 'salvage' as const })), ...yard.map((item) => ({ item, from: 'yard' as const }))];
}
