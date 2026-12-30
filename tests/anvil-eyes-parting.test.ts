/** Eyes and parting (docs/04 §8.4 and §8.5). */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape } from '../src/contracts/billet';
import { BILLET } from '../src/contracts/constants';
import type { Eye } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { cheekM, cutOnHardy, driftEye, EYE, eyeAtM, punchEye, swell, type EyeBlow } from '../src/forge/hotWork';
import { drawnHoles, drawnShape } from '../src/core/barLook';
import { endPiece } from '../src/core/stations/history';
import { createWorkpieceStore } from '../src/core/workpiece';
import { sever } from '../src/forge/sever';
import { toolLine } from '../src/game/anvilTools';

const N = BILLET.stations;
const HOT = 1350;
const heat = (tempK: number, slag = 0.5): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N),
  composition: { c: 0.08, s: 0.01, p: 0.02, slag },
});
const bar = () => forge.createStock({ lengthM: 0.3, widthM: 0.026, thicknessM: 0.022 });

/** Blows on the punch or the drift until it says something else than that it goes on. */
function drive(tool: 'punch' | 'drift', shape: BilletShape, eyes: Eye[], rollRad: number, tempK = HOT, acrossM = 0, slag = 0.5) {
  let blows = 0, damage = 0, last: EyeBlow | { blocked: string };
  do {
    const blow = { atM: 0.15, rollRad, energyJ: 90, acrossM };
    last = tool === 'punch' ? punchEye(shape, heat(tempK, slag), eyes, blow, 0.08) : driftEye(shape, heat(tempK, slag), eyes, blow, 0.08);
    if ('blocked' in last) break;
    eyes = last.eyes;
    damage += Math.max(...last.damage);
    blows++;
  } while ((last.said === 'sinks' || last.said === 'opens') && blows < 200);
  return { eyes, blows, damage, last };
}

describe('an eye', () => {
  it('is punched from one side until it feels solid, then through from the other, and drifted wide', () => {
    const shape = bar();
    const before = forge.volumeM3(shape), section = shape.section.slice();
    const first = drive('punch', shape, [], 0);
    expect(first.last).toMatchObject({ said: 'solid' });
    // More blows from this side get no deeper.
    expect(drive('punch', shape, first.eyes, 0).eyes[0]!.depth01).toBe(first.eyes[0]!.depth01);
    expect(drive('drift', shape, first.eyes, 0).last).toHaveProperty('blocked');
    const second = drive('punch', shape, first.eyes, Math.PI);
    expect(second.last).toMatchObject({ said: 'through' });
    const wide = drive('drift', shape, second.eyes, Math.PI);
    expect(wide.last).toMatchObject({ said: 'full' });
    const eye = wide.eyes[0]!;
    expect(eye).toMatchObject({ depth01: 1 });
    expect(eye.widthM).toBeCloseTo(EYE.drift.widthM, 5);
    expect(eye.lengthM).toBeGreaterThan(eye.widthM * 1.3);
    expect(cheekM(shape, eye)).toBeGreaterThanOrEqual(0.004);
    // A heat or two, not one blow and not a morning.
    const blows = first.blows + second.blows + wide.blows;
    expect(blows).toBeGreaterThan(8);
    expect(blows).toBeLessThan(45);
    // No metal is lost: the shape is the metal, and nothing touched it.
    expect(forge.volumeM3(shape)).toBe(before);
    expect(shape.section).toEqual(section);
    expect(first.damage + second.damage + wide.damage).toBeLessThan(0.3);
  });

  it('is drawn with the metal it pushed aside: outline less hole is what the bar holds there', () => {
    const shape = bar();
    const eye: Eye = { station: 24, along01: 0, axisRad: -Math.PI / 2, acrossM: 0, lengthM: 0.032, widthM: 0.02, depth01: 1 };
    const out = swell(shape, [eye]);
    const grown = forge.volumeM3(out) - forge.volumeM3(shape);
    const hole = (Math.PI / 4) * eye.lengthM * eye.widthM * 0.022;
    expect(grown / hole).toBeGreaterThan(0.9);
    expect(grown / hole).toBeLessThan(1.35);
    // The cheeks stand out beside it, and nowhere else.
    const width = (s: BilletShape, i: number) => Math.max(...Array.from({ length: 16 }, (_, j) => Math.abs(s.section[(i * 16 + j) * 2]!))) * 2;
    expect(width(out, 24)).toBeGreaterThan(0.043);
    expect(width(out, 30)).toBeCloseTo(0.026, 5);
    expect(swell(shape, undefined)).toBe(shape);
  });

  it('keeps 4 mm of iron on each side, and an eye off the centre has one thin cheek', () => {
    const shape = bar();
    expect(drive('punch', shape, [], 0, HOT, 0.009).last).toHaveProperty('blocked');
    const { eyes } = drive('punch', shape, [], 0, HOT, 0.003);
    expect(cheekM(shape, eyes[0]!)).toBeLessThan(cheekM(shape, drive('punch', shape, [], 0).eyes[0]!) - 0.002);
  });

  it('cracks the bar when punched cold, and slag splits where clean iron opens', () => {
    const hot = drive('punch', bar(), [], 0), cold = drive('punch', bar(), [], 0, 700), slaggy = drive('punch', bar(), [], 0, 1200, 0, 8);
    expect(cold.damage).toBeGreaterThan(4 * hot.damage);
    expect(slaggy.damage).toBeGreaterThan(4 * hot.damage);
  });

  it('is found again from either end of the bar, and drawn with its long side along it', () => {
    const shape = bar();
    const { eyes } = drive('punch', shape, [], 0);
    expect(eyeAtM(shape, eyes[0]!)).toBeCloseTo(0.15, 6);
    const [view] = drawnHoles({ shape, eyes });
    expect(view).toMatchObject({ longM: EYE.punch.lengthM / 2, radiusM: EYE.punch.widthM / 2, through: false });
    // It goes in at the face that was up, and down.
    expect(view!.axis[1]).toBeCloseTo(-1, 6);
    expect(drawnShape({ shape, eyes })).not.toBe(shape);
  });
});

describe('the hardy', () => {
  const cut = (tempK: number) => {
    let depthM = 0, blows = 0, parts = false;
    while (!parts && blows < 400) {
      ({ depthM, parts } = cutOnHardy(bar(), heat(tempK), { atM: 0.15, rollRad: 0, energyJ: 90 }, depthM, 0.08));
      blows++;
    }
    return blows;
  };
  it('parts a hot bar in one heat, and cold iron hardly at all', () => {
    expect(cut(1350)).toBeGreaterThan(3);
    expect(cut(1350)).toBeLessThan(16);
    expect(cut(1100)).toBeGreaterThan(cut(1350));
    expect(cut(293)).toBeGreaterThan(4 * cut(1350));
  });
});

describe('a cut near an eye', () => {
  const EYE_AT = 0.15;
  /** A bar of uneven slabs with a drifted eye in the middle of it, cut at `atM`: what stays, and what falls. */
  function cutBar(atM: number, slabsM: readonly [number, number] = [0.0044, 0.0081]) {
    const store = createWorkpieceStore();
    const { shape } = store.piece();
    shape.ds.forEach((_, i) => { shape.ds[i] = slabsM[i % 2]!; });
    let station = 0, begins = 0;
    while (begins + shape.ds[station]! < EYE_AT) begins += shape.ds[station++]!;
    store.setEyes([{ station, along01: (EYE_AT - begins) / shape.ds[station]!, axisRad: 0, acrossM: 0, lengthM: EYE.drift.lengthM, widthM: EYE.drift.widthM, depth01: 1 }]);
    const whole = forge.volumeM3(shape), lengthM = forge.lengthM(shape);
    const fell = endPiece(store.piece(), atM, 'tip')!.piece;
    const cut = sever(shape, atM, 'tang');
    if ('blocked' in cut) throw new Error(cut.blocked);
    store.remove(cut.shape, cut.source);
    const kept = store.piece();
    // An eye is no metal, so none goes with it.
    expect(forge.volumeM3(kept.shape) + forge.volumeM3(fell.shape)).toBeCloseTo(whole, 10);
    const where = (piece: typeof fell) => (piece.eyes ?? []).map((eye) => eyeAtM(piece.shape, eye));
    return { kept: where(kept), fell: where(fell), lengthM };
  }

  it('leaves the eye where it was, on the piece that holds all of it', () => {
    for (const atM of [0.17, 0.1701, 0.18, 0.2, 0.25]) {
      const { kept, fell } = cutBar(atM);
      expect(fell, `${atM}`).toEqual([]);
      expect(kept[0], `${atM}`).toBeCloseTo(EYE_AT, 6);
    }
    for (const atM of [0.05, 0.1, 0.12, 0.13]) {
      const { kept, fell } = cutBar(atM);
      expect(kept, `${atM}`).toEqual([]);
      expect(fell[0], `${atM}`).toBeCloseTo(EYE_AT - atM, 6);
    }
  });
  it('finds it on a slab that was itself cut, as long slabs of a drawn bar are', () => {
    // The eye's slab runs from 0.130 to 0.1515, and then from 0.148 to 0.168.
    expect(cutBar(0.1325, [0.029, 0.0215]).fell[0]).toBeCloseTo(EYE_AT - 0.1325, 6);
    expect(cutBar(0.167, [0.036, 0.02]).kept[0]).toBeCloseTo(EYE_AT, 6);
  });
  it('through it leaves two open forks, and no eye on either', () => {
    for (let mm = 135; mm <= 165; mm++) expect(cutBar(mm / 1000), `${mm} mm`).toMatchObject({ kept: [], fell: [] });
  });
  it('is said at the hardy before the blow, and again while it goes on', () => {
    const facts = { tool: 'hardy', cold: false, fallsM: 0.15, eye: null } as const;
    expect(toolLine({ ...facts, kerf01: 0, throughEye: true })).toMatch(/That goes through the eye\./);
    expect(toolLine({ ...facts, kerf01: 0.4, throughEye: true })).toMatch(/^That goes through the eye\. 40 % through/);
    expect(toolLine({ ...facts, kerf01: 0, throughEye: false })).not.toMatch(/eye/);
  });
});
