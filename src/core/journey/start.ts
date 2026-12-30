/** What lies about when a Journey begins: the only list of salvage (docs/05 §1.1). */
import type { MassSource, NewItem, Where } from '../../contracts/item';
import { DAY } from '../../contracts/journey';
import { LAMP_NAIL, NAILS } from '../../world/journey';
import { HOOK_Y } from '../../world/mine/lamp';
import { oldPiece, shaped, type OldPiece } from './pieces';

const floor = (x: number, z: number, yaw = 0, y = 0): Where => ({ at: 'floor', place: 'smithy', pose: { x, y, z, yaw } });
const thing = (name: string, where: Where): NewItem => ({ kind: 'thing', thing: name, where });
const heap = (stuff: string, massKg: number, x: number, z: number): NewItem => ({ kind: 'heap', stuff, massKg, where: floor(x, z) });

/** On the nails over the cot, one after another from the corner to the door. */
const HUNG = ['pryBar', 'woodSaw', 'axe', 'drawknife', 'woodChisel', 'waterFlask'];
const hung = (name: string, i: number): NewItem => thing(name, { at: 'floor', place: 'smithy', pose: { x: NAILS.x[i]!, y: NAILS.y, z: NAILS.z, yaw: Math.PI, roll: Math.PI / 2 } });
/** What went down with the hood. It is there, and nobody can reach it until the rubble is cleared: whoever clears it moves it. */
export const UNDER_THE_HOOD = ['temperPlate', 'oilPot', 'compass'] as const;
const BURIED: Where = { at: 'away', why: 'under the fallen hood' };

/** Wrought iron from before, as good as it was then. */
const OLD_IRON = { c: 0.12, s: 0.015, p: 0.05, slag: 2.2 } as const;
const before = { from: "the old smith's rack" };

/** The worn pick: a blunt poll, and one long point that is as the Pick outline has it but for its end, rolled over to a stub a finger thick. */
const pick: OldPiece = {
  name: 'Pick',
  shape: shaped(0.42, [[0, 0.02, 0.016], [0.25, 0.026, 0.021], [0.38, 0.036, 0.024], [0.45, 0.028, 0.021], [0.64, 0.024, 0.02], [0.84, 0.0137, 0.012], [1, 0.013, 0.012]]),
  guide: 'Pick',
  composition: { c: 0.45, s: 0.012, p: 0.03, slag: 1.2 },
  // Somebody hardened its ends once, and years of sharpening have used most of that up.
  hv: (t) => 160 + 100 * Math.abs(2 * t - 1),
  eyes: [{ station: 18, along01: 0, axisRad: Math.PI / 2, acrossM: 0, lengthM: 0.032, widthM: 0.018, depth01: 1 }],
};
const bar = (lengthM: number): OldPiece => ({ name: 'Bar', shape: shaped(lengthM, [[0, 0.024, 0.024], [1, 0.024, 0.024]]), composition: { ...OLD_IRON }, origin: before });

export function startingItems(): { item: NewItem; from: MassSource }[] {
  const salvage: NewItem[] = [
    { ...oldPiece(pick, DAY.startH, floor(0.12, -0.2, 0.6)), handle: { wood: 'ash', moisture01: 0.12, kind: 'eye', loose01: 0.2 } },
    oldPiece(bar(0.3), DAY.startH, { at: 'holder', holder: 'rack', slot: 0 }),
    oldPiece(bar(0.26), DAY.startH, { at: 'holder', holder: 'rack', slot: 1 }),
    thing('sledge', floor(1, 0.55, 0.3)),
    thing('hammer', floor(2.1, 0.8)),
    thing('hardy', floor(2.1, 1)),
    thing('nailPlate', floor(2.1, 1.2)),
    thing('eyePunch', floor(2.45, 0.8)),
    thing('drift', floor(2.45, 1)),
    ...HUNG.map(hung),
    thing('lamp', { at: 'floor', place: 'smithy', pose: { x: LAMP_NAIL.x, y: LAMP_NAIL.y - HOOK_Y, z: LAMP_NAIL.z, yaw: 0 } }),
    thing('basket', floor(2.6, 1.3)),
    ...UNDER_THE_HOOD.map((name) => thing(name, BURIED)),
  ];
  // West of the door, off the ways to the adit, the gate and the fires (`YARD_WAYS` in `core/building/sites.ts`).
  const yard: NewItem[] = [
    heap('cordwood', 300, -2.2, 5.5),
    heap('charcoal', 30, -0.35, 3.6),
    heap('fieldstone', 400, -2.5, 3.75),
    heap('oldBrick', 80, -1.3, 3.5),
    heap('clay', 30, -1.35, 4.35),
    heap('sand', 15, -0.8, 4.9),
    thing('brickMould', floor(-0.75, 4.35)),
    // Down from the roof, on the side where it has its hole.
    heap('slate', 200, 2.95, 3.5),
  ];
  return [...salvage.map((item) => ({ item, from: 'salvage' as const })), ...yard.map((item) => ({ item, from: 'yard' as const }))];
}

