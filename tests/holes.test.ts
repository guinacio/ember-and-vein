/** Holes (M6): where they sit, whether they fit, how they follow a `remove`, saves and the shader view. */
import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { MAX_HOLES, type Hole } from '../src/contracts/workpiece';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { abrade, sever, toolNormal } from '../src/forge/bench';
import { planCut } from '../src/forge/cut';
import {
  acrossOf, DRILL_M_PER_TURN, HOLE_WALL_M, holeAtM, holeBlocked, holeView, isThrough, locate, normalAngle, parseHoles,
  planDrill, remapHoles, throughDepthM,
} from '../src/game/holes';

const N = BILLET.stations;
/** Drilling down through the thickness: from the top face (+v) toward -v. */
const DOWN = normalAngle(-Math.PI / 2);

function holeAt(atM: number, patch: Partial<Hole> = {}): Hole {
  const shape = forge.createStock(STOCK);
  return { ...locate(shape, atM), axisRad: DOWN, acrossM: 0, diameterM: 0.005, depthM: STOCK.thicknessM, ...patch };
}

/** The hole axis's position across, measured from the tong axis (bar frame). */
function absoluteAcross(shape: ReturnType<typeof forge.createStock>, hole: Hole): number {
  const [au, av] = acrossOf(hole.axisRad);
  return hole.acrossM + shape.offset[2 * hole.station]! * au + shape.offset[2 * hole.station + 1]! * av;
}

describe('hole position', () => {
  it('locates a point along the bar by station and fraction, and back', () => {
    const shape = forge.createStock(STOCK);
    for (const atM of [0.0, 0.031, 0.15, 0.2999]) {
      expect(holeAtM(shape, holeAt(atM))).toBeCloseTo(atM, 9);
    }
  });

  it('is through once drilled to the section extent along its axis', () => {
    const shape = forge.createStock(STOCK);
    expect(throughDepthM(shape, holeAt(0.1))).toBeCloseTo(STOCK.thicknessM, 7);
    expect(isThrough(shape, holeAt(0.1))).toBe(true);
    expect(isThrough(shape, holeAt(0.1, { depthM: 0.01 }))).toBe(false);
  });
});

describe('wall rule', () => {
  const shape = forge.createStock(STOCK);
  it('accepts a hole with metal all round', () => {
    expect(holeBlocked(shape, holeAt(0.1))).toBeNull();
  });

  it('refuses a hole too near either end of the bar', () => {
    const r = 0.0025;
    expect(holeBlocked(shape, holeAt(r + HOLE_WALL_M - 0.0002))).toBe('Too near the end of the bar');
    expect(holeBlocked(shape, holeAt(STOCK.lengthM - r - HOLE_WALL_M + 0.0002))).toBe('Too near the end of the bar');
    expect(holeBlocked(shape, holeAt(r + HOLE_WALL_M + 0.0005))).toBeNull();
  });

  it('refuses a hole too near the side of the bar', () => {
    const edge = STOCK.widthM / 2 - 0.0025;
    // acrossM is measured along (-sin a, cos a) = (1, 0) for a hole drilled straight down.
    expect(acrossOf(DOWN)[0]).toBeCloseTo(1, 12);
    expect(holeBlocked(shape, holeAt(0.1, { acrossM: edge - HOLE_WALL_M + 0.0003 }))).toBe('Too little metal around it for a hole');
    expect(holeBlocked(shape, holeAt(0.1, { acrossM: edge - HOLE_WALL_M - 0.0003 }))).toBeNull();
  });
});

describe('drill plan', () => {
  const shape = forge.createStock(STOCK);
  it('starts a hole, then deepens the one the bit is in', () => {
    const start = planDrill(shape, [], 0.1, DOWN, 0.005);
    expect(start).toMatchObject({ start: { axisRad: DOWN, diameterM: 0.005, depthM: 0 } });
    const begun = { ...(start as { start: Hole }).start, depthM: DRILL_M_PER_TURN };
    expect(planDrill(shape, [begun], 0.1015, DOWN, 0.005)).toEqual({ index: 0 });
    expect(planDrill(shape, [{ ...begun, depthM: STOCK.thicknessM }], 0.1, DOWN, 0.005)).toEqual({ blocked: 'That hole is through.' });
  });

  it('refuses a ninth hole', () => {
    const holes = Array.from({ length: MAX_HOLES }, (_, k) => holeAt(0.02 + k * 0.025));
    expect(planDrill(shape, holes, 0.28, DOWN, 0.003)).toEqual({ blocked: `No room for more than ${MAX_HOLES} holes.` });
    expect('start' in planDrill(shape, holes.slice(1), 0.28, DOWN, 0.003)).toBe(true);
  });

  it('refuses by the wall rule', () => {
    expect(planDrill(shape, [], 0.002, DOWN, 0.005)).toEqual({ blocked: 'Too near the end of the bar' });
  });
});

describe('holes follow a remove', () => {
  it('filing one face of a holed station leaves the hole where it was in the material', () => {
    const store = createWorkpieceStore();
    const hole = holeAt(0.13);
    store.setHoles([hole]);
    const before = store.piece().shape;
    const across = absoluteAcross(before, hole);
    // File the +u side face: the station's centroid moves toward -u.
    const [nu, nv] = toolNormal(0, Math.PI / 2);
    let shape = before;
    for (let k = 0; k < 10; k++) {
      const pass = abrade(shape, { fromM: 0.12, toM: 0.14, nu, nv, depthM: 0.0003, minEdgeM: 0 });
      store.remove(pass.shape, pass.source, pass.slots);
      shape = store.piece().shape;
    }
    const after = store.piece();
    const moved = after.holes![0]!;
    expect(Math.abs(after.shape.offset[2 * moved.station]! - before.offset[2 * hole.station]!)).toBeGreaterThan(1e-4);
    expect(absoluteAcross(after.shape, moved)).toBeCloseTo(across, 6);
    expect(Math.abs(absoluteAcross(after.shape, moved) - across)).toBeLessThan(1e-6);
    expect(holeAtM(after.shape, moved)).toBeCloseTo(0.13, 9);
  });

  it('a tip cut leaves a tang hole the same distance from the tang end', () => {
    const store = createWorkpieceStore();
    store.setHoles([holeAt(0.03)]);
    const cut = sever(store.piece().shape, 0.2, 'tang');
    if ('blocked' in cut) throw new Error(cut.blocked);
    store.remove(cut.shape, cut.source);
    const [hole] = store.piece().holes!;
    expect(Math.abs(holeAtM(store.piece().shape, hole!) - 0.03)).toBeLessThan(1e-4);
  });

  it('cutting material off the tang end moves the hole with it', () => {
    const store = createWorkpieceStore();
    store.setHoles([holeAt(0.25)]);
    const cut = sever(store.piece().shape, 0.07, 'tip');
    if ('blocked' in cut) throw new Error(cut.blocked);
    store.remove(cut.shape, cut.source);
    const [hole] = store.piece().holes!;
    expect(Math.abs(holeAtM(store.piece().shape, hole!) - 0.18)).toBeLessThan(1e-4);
  });

  it('a trim that splits slabs keeps the hole in place', () => {
    const store = createWorkpieceStore();
    store.setHoles([holeAt(0.1)]);
    const plan = planCut(store.piece().shape, 'Trim', 0.2, 0, 0.5);
    expect(plan.blocked).toBeUndefined();
    store.remove(plan.shape, plan.source, plan.slots);
    const [hole] = store.piece().holes!;
    expect(Math.abs(holeAtM(store.piece().shape, hole!) - 0.1)).toBeLessThan(1e-4);
  });

  it('a cut through the hole station drops the hole', () => {
    const store = createWorkpieceStore();
    const hole = holeAt(0.2);
    store.setHoles([hole, holeAt(0.05)]);
    // Cut inside the hole's own slab, keeping the tang side.
    const cut = sever(store.piece().shape, holeAtM(store.piece().shape, hole) - 0.001, 'tang');
    if ('blocked' in cut) throw new Error(cut.blocked);
    store.remove(cut.shape, cut.source);
    expect(store.piece().holes!.map((h) => holeAtM(store.piece().shape, h))).toEqual([expect.closeTo(0.05, 4)]);
  });

  it('a hole beyond a sever on the dropped side goes with the offcut', () => {
    const shape = forge.createStock(STOCK);
    const cut = sever(shape, 0.15, 'tang');
    if ('blocked' in cut) throw new Error(cut.blocked);
    expect(remapHoles([holeAt(0.25)], shape, cut.shape, cut.source)).toEqual([]);
  });
});

describe('parseHoles', () => {
  it('accepts no holes and normalises the axis angle', () => {
    expect(parseHoles({})).toBe(true);
    const piece = { holes: [{ ...holeAt(0.1), axisRad: -Math.PI / 2 }] };
    expect(parseHoles(piece)).toBe(true);
    expect(piece.holes[0]!.axisRad).toBeCloseTo(DOWN, 12);
    expect(piece.holes[0]!.axisRad).toBeGreaterThanOrEqual(0);
  });

  it('rejects more than MAX_HOLES and malformed holes', () => {
    expect(parseHoles({ holes: Array.from({ length: MAX_HOLES + 1 }, () => holeAt(0.1)) })).toBe(false);
    expect(parseHoles({ holes: 'no' })).toBe(false);
    for (const patch of [
      { station: N }, { station: -1 }, { station: 1.5 }, { along01: 1.2 }, { axisRad: NaN }, { acrossM: Infinity },
      { diameterM: 0 }, { diameterM: 0.2 }, { depthM: -1 },
    ]) {
      expect(parseHoles({ holes: [{ ...holeAt(0.1), ...patch }] }), JSON.stringify(patch)).toBe(false);
    }
    expect(parseHoles({ holes: [null] })).toBe(false);
  });
});

describe('hole view', () => {
  it('puts the entry on the face the drill went in by, the axis along the drilling direction', () => {
    const shape = forge.createStock(STOCK);
    const view = holeView(shape, holeAt(0.1, { depthM: 0.004 }));
    expect(view.entry[0]).toBeCloseTo(0.1, 9);
    expect(view.entry[1]).toBeCloseTo(STOCK.thicknessM / 2, 7); // y = v: the top face
    expect(view.entry[2]).toBeCloseTo(0, 7);
    expect(view.axis[1]).toBeCloseTo(-1, 12);
    expect(view.radiusM).toBe(0.0025);
    expect(view.depthM).toBe(0.004);
  });
});
