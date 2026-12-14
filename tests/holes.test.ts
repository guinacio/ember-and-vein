/** Holes (M6): where they sit, whether they fit, how they follow a `remove`, saves and the shader view. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { MAX_HOLES, type Hole } from '../src/contracts/workpiece';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { abrade, sever, toolNormal } from '../src/forge/bench';
import { planCut } from '../src/forge/cut';
import {
  acrossOf, DRILL_M_PER_TURN, HOLE_WALL_M, holeAtM, holeBlocked, holeTip, holeView, isThrough, locate, normalAngle,
  drillReadout, holeCount, parseHoles, planDrill, remapHoles, throughDepthM,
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

  // Review regression: turning the bar over or a quarter turn, or aiming beside a hole, used to start a second one.
  it('never starts a hole on, across or overlapping another', () => {
    const through = holeAt(0.1);
    const blind = holeAt(0.1, { depthM: DRILL_M_PER_TURN });
    const UP = normalAngle(Math.PI / 2);
    expect(planDrill(shape, [through], 0.1, UP, 0.005)).toEqual({ blocked: 'That hole is through.' });
    expect(planDrill(shape, [blind], 0.1, UP, 0.005)).toEqual({ blocked: 'Drill that hole from the face it was started on.' });
    expect(planDrill(shape, [blind], 0.1, 0, 0.005)).toEqual({ blocked: 'Too near another hole: move 6.5 mm further from it.' });
    expect(planDrill(shape, [through], 0.103, DOWN, 0.005)).toEqual({ blocked: 'Too near another hole: move 3.5 mm further from it.' });
    expect('start' in planDrill(shape, [through], 0.1 + 0.0051 + HOLE_WALL_M, DOWN, 0.005)).toBe(true);
  });
});

describe('the metal along the hole axis', () => {
  // Review regression: through depth and the entry came from the section's extent, not the chord on the axis line.
  it('on a wedge, the hole comes through at the wedge thickness and enters on the sloped face', () => {
    const stock = forge.createStock({ ...STOCK, widthM: 0.03, thicknessM: 0.004 });
    // One pass leaves a plane through (15, 2) mm and (-15, -1) mm in (u, v): the tool rides on the (-15, 2) corner.
    const len = Math.hypot(3, 30);
    const nu = -3 / len, nv = 30 / len;
    const depthM = (nu * -0.015 + nv * 0.002) - (nu * 0.015 + nv * 0.002);
    const wedge = abrade(stock, { fromM: 0, toM: forge.lengthM(stock), nu, nv, depthM, minEdgeM: 0 }).shape;
    const i = 20;
    const atM = holeAtM(wedge, { station: i, along01: 0.5 } as Hole);
    const plan = planDrill(wedge, [], atM, DOWN, 0.005);
    if (!('start' in plan)) throw new Error(JSON.stringify(plan));
    // The top surface over the axis line, in the bar frame.
    const cu = wedge.offset[2 * i]!;
    let top = -Infinity, bottom = Infinity;
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (i * BILLET.radial + j) * 2;
      bottom = Math.min(bottom, wedge.section[k + 1]! + wedge.offset[2 * i + 1]!);
      top = Math.max(top, wedge.section[k + 1]! + wedge.offset[2 * i + 1]!);
    }
    const surface = (0.002 * (cu + 0.015) - 0.001 * (0.015 - cu)) / 0.03;
    expect(throughDepthM(wedge, plan.start)).toBeCloseTo(surface - bottom, 6);
    expect(throughDepthM(wedge, plan.start)).toBeLessThan(top - bottom - 1e-4);
    const view = holeView(wedge, plan.start);
    expect(view.entry[1]).toBeCloseTo(surface, 6);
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

  // Review regressions: keeping or dropping a hole went by its slab's length, not by where the cut was.
  it('a cut in the next slab that passes through the hole drops it', () => {
    const shape = forge.createStock(STOCK);
    const hole = holeAt(0.0681);
    const x = holeAtM(shape, hole);
    const cut = sever(shape, x + 0.0008, 'tang');
    if ('blocked' in cut) throw new Error(cut.blocked);
    expect(cut.source.includes(hole.station)).toBe(true);
    expect(remapHoles([hole], shape, cut.shape, cut.source)).toEqual([]);
  });

  it('a cut in the hole slab that clears the hole keeps it in place, on either side', () => {
    const shape = forge.createStock(STOCK);
    const hole = holeAt(0.194);
    const x = holeAtM(shape, hole);
    const tang = sever(shape, x + 0.0025 + 0.0015 + 0.001, 'tang');
    if ('blocked' in tang) throw new Error(tang.blocked);
    const [kept] = remapHoles([hole], shape, tang.shape, tang.source);
    expect(Math.abs(holeAtM(tang.shape, kept!) - x)).toBeLessThan(1e-4);
    const tip = sever(shape, x - 0.0025 - 0.0015 - 0.001, 'tip');
    if ('blocked' in tip) throw new Error(tip.blocked);
    const [moved] = remapHoles([hole], shape, tip.shape, tip.source);
    expect(Math.abs(holeAtM(tip.shape, moved!) - 0.005)).toBeLessThan(1e-4);
  });

  it('grinding a face through the side of a hole drops it, and grinding its entry face makes a blind hole shallower', () => {
    const shape = forge.createStock(STOCK);
    const side = toolNormal(0, Math.PI / 2);
    const broken = abrade(shape, { fromM: 0.12, toM: 0.135, nu: side[0], nv: side[1], depthM: STOCK.widthM / 2 - 0.001, minEdgeM: 0 });
    expect(remapHoles([holeAt(0.1275)], shape, broken.shape, broken.source)).toEqual([]);
    const [nu, nv] = toolNormal(0, 0);
    const blind = holeAt(0.1275, { depthM: 0.003 });
    const faced = abrade(shape, { fromM: 0.1, toM: 0.15, nu, nv, depthM: 0.001, minEdgeM: 0 });
    const [shallower] = remapHoles([blind], shape, faced.shape, faced.source);
    expect(shallower!.depthM).toBeCloseTo(0.002, 6);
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

// Lead review regressions: a hole's depth follows the metal around it, zero-depth holes go, holes stay tang first.
describe('hole depth follows the metal', () => {
  const hot = (): BilletMaterialState => ({
    surfaceK: new Float32Array(N).fill(1273), coreK: new Float32Array(N).fill(1273), workHardening: new Float32Array(N),
  });
  const holed = (patch: Partial<Hole> = {}) => {
    const store = createWorkpieceStore();
    store.setHoles([holeAt(0.15, patch)]);
    return store;
  };
  const only = (store: ReturnType<typeof createWorkpieceStore>) => store.piece().holes![0]!;

  it('filing the exit face keeps a through hole through, and its bore inside the bar', () => {
    const store = holed();
    const [nu, nv] = toolNormal(Math.PI, 0);
    const pass = abrade(store.piece().shape, { fromM: 0.13, toM: 0.17, nu, nv, depthM: 0.001, minEdgeM: 0 });
    store.remove(pass.shape, pass.source, pass.slots);
    const hole = only(store);
    const chord = throughDepthM(store.piece().shape, hole);
    expect(chord).toBeCloseTo(STOCK.thicknessM - 0.001, 6);
    expect(hole.depthM).toBeCloseTo(chord, 9);
    expect(holeView(store.piece().shape, hole)).toMatchObject({ depthM: expect.closeTo(chord, 9), through: true });
  });

  it('a hot blow that thins the bar keeps a through hole through the new thickness', () => {
    const store = holed();
    store.strike(hot(), { atM: 0.15, rollRad: 0, energyJ: 60, hammer: 'face' });
    const hole = only(store);
    const chord = throughDepthM(store.piece().shape, hole);
    expect(chord).toBeLessThan(STOCK.thicknessM - 1e-5);
    expect(hole.depthM).toBeCloseTo(chord, 9);
    expect(holeView(store.piece().shape, hole).depthM).toBeLessThanOrEqual(chord + 1e-12);
  });

  it('an edge upset that thickens the bar does not make a through hole blind', () => {
    const store = holed();
    store.strike(hot(), { atM: 0.15, rollRad: Math.PI / 2, energyJ: 60, hammer: 'face' });
    const hole = only(store);
    expect(throughDepthM(store.piece().shape, hole)).toBeGreaterThan(STOCK.thicknessM + 1e-6);
    expect(isThrough(store.piece().shape, hole)).toBe(true);
    expect(planDrill(store.piece().shape, [hole], 0.15, DOWN, 0.005)).toEqual({ blocked: 'That hole is through.' });
  });

  it('a blind hole is never deeper than the metal after a blow', () => {
    const store = holed({ depthM: STOCK.thicknessM - 0.0002 });
    store.strike(hot(), { atM: 0.15, rollRad: 0, energyJ: 60, hammer: 'face' });
    expect(only(store).depthM).toBeLessThanOrEqual(throughDepthM(store.piece().shape, only(store)) + 1e-12);
  });

  it('grinding the entry face past the bottom of a blind hole removes it', () => {
    const shape = forge.createStock(STOCK);
    const [nu, nv] = toolNormal(0, 0);
    const faced = abrade(shape, { fromM: 0.13, toM: 0.17, nu, nv, depthM: 0.0015, minEdgeM: 0 });
    expect(remapHoles([holeAt(0.15, { depthM: 0.001 })], shape, faced.shape, faced.source)).toEqual([]);
    const [kept] = remapHoles([holeAt(0.15, { depthM: 0.002 })], shape, faced.shape, faced.source);
    expect(kept!.depthM).toBeCloseTo(0.0005, 6);
  });

  it('keeps holes tang first after drilling and after remaps', () => {
    const store = createWorkpieceStore();
    store.setHoles([holeAt(0.2), holeAt(0.05), holeAt(0.12)]);
    const at = () => store.piece().holes!.map((h) => holeAtM(store.piece().shape, h));
    expect(at()).toEqual([expect.closeTo(0.05, 6), expect.closeTo(0.12, 6), expect.closeTo(0.2, 6)]);
    const shape = forge.createStock(STOCK);
    const cut = sever(shape, 0.03, 'tip');
    if ('blocked' in cut) throw new Error(cut.blocked);
    const moved = remapHoles([holeAt(0.2), holeAt(0.05)], shape, cut.shape, cut.source);
    expect(moved.map((h) => holeAtM(cut.shape, h))).toEqual([expect.closeTo(0.02, 4), expect.closeTo(0.17, 4)]);
  });

  it('the bit sits where the hole goes, on the station centroid, not on the tong axis', () => {
    // File one side so the station centroid moves off the tong axis.
    const stock = forge.createStock(STOCK);
    const [nu, nv] = toolNormal(0, Math.PI / 2);
    const shape = abrade(stock, { fromM: 0.13, toM: 0.17, nu, nv, depthM: 0.004, minEdgeM: 0 }).shape;
    const plan = planDrill(shape, [], 0.15, DOWN, 0.005);
    if (!('start' in plan)) throw new Error(JSON.stringify(plan));
    const i = plan.start.station;
    expect(Math.abs(shape.offset[2 * i]!)).toBeGreaterThan(1e-3);
    const tip = holeTip(shape, plan.start);
    expect(tip.u).toBeCloseTo(shape.offset[2 * i]!, 9);
    expect(tip.v).toBeCloseTo(shape.offset[2 * i + 1]! + STOCK.thicknessM / 2, 6);
    expect(tip.x).toBeCloseTo(0.15, 9);
  });
});

// Playtest fix R7: a 0.7 mm dimple read as "1 holes".
describe('drill readout', () => {
  const blade = forge.createStock({ ...STOCK, widthM: 0.03, thicknessM: 0.006 });
  const begun = (atM: number, depthM: number, diameterM = 0.005): Hole => ({ ...locate(blade, atM), axisRad: DOWN, acrossM: 0, diameterM, depthM });

  it('a new hole says what it has to go through', () => {
    const plan = planDrill(blade, [], 0.1, DOWN, 0.005);
    expect(drillReadout(blade, [], plan)).toEqual({ work: 'new 5 mm hole · 0 / 6.0 mm', count: 'no holes' });
    expect(drillReadout(blade, [], planDrill(blade, [], 0.1, DOWN, 0.003)).work).toBe('new 3 mm hole · 0 / 6.0 mm');
  });

  it('the hole under the bit shows its depth against the metal along its axis', () => {
    const holes = [begun(0.1, 0.0007)];
    const plan = planDrill(blade, holes, 0.1, DOWN, 0.005);
    expect(plan).toEqual({ index: 0 });
    expect(drillReadout(blade, holes, plan)).toEqual({ work: '5 mm hole · 0.7 / 6.0 mm deep', count: '1 started, none through' });
    // One full turn of the brace in stock: 0.4 of 24 mm.
    const stock = forge.createStock(STOCK);
    const one = [{ ...holeAt(0.1), depthM: DRILL_M_PER_TURN }];
    expect(drillReadout(stock, one, planDrill(stock, one, 0.1, DOWN, 0.005)).work).toBe('5 mm hole · 0.4 / 24.0 mm deep');
  });

  // Regression (review): over a hole the brace deepens that hole at its own size, whichever bit is in it, and the
  // line said "5 mm bit" with the 3 mm bit in the brace. It names the hole.
  it('names the hole under the brace, not the bit in it', () => {
    const holes = [begun(0.1, 0.0007)];
    const plan = planDrill(blade, holes, 0.1, DOWN, 0.003);
    expect(plan).toEqual({ index: 0 });
    expect(drillReadout(blade, holes, plan).work).toBe('5 mm hole · 0.7 / 6.0 mm deep');
  });

  // Regression (review): both figures were rounded to a tenth while "through" is decided exactly, so a blind hole
  // within 0.05 mm of breaking through read "24.0 / 24.0 mm deep" beside "(0 through)".
  it('never prints a blind hole as deep as the metal', () => {
    const stock = forge.createStock(STOCK);
    const holes = [{ ...holeAt(0.1), depthM: STOCK.thicknessM - 0.00004 }];
    expect(isThrough(stock, holes[0]!)).toBe(false);
    const plan = planDrill(stock, holes, 0.1, DOWN, 0.005);
    expect(plan).toEqual({ index: 0 });
    expect(drillReadout(stock, holes, plan)).toEqual({ work: '5 mm hole · 23.9 / 24.0 mm deep', count: '1 started, none through' });
  });

  it('a hole that is through says so, and is counted as through', () => {
    const holes = [begun(0.1, 0.006), begun(0.2, 0.0012, 0.003)];
    expect(drillReadout(blade, holes, planDrill(blade, holes, 0.1, DOWN, 0.005))).toEqual({ work: 'That hole is through.', count: '1 through · 1 started' });
    expect(drillReadout(blade, holes, planDrill(blade, holes, 0.2, DOWN, 0.003)).work).toBe('3 mm hole · 1.2 / 6.0 mm deep');
  });

  it('shows why the bit cannot go here', () => {
    const holes = [begun(0.1, 0.002)];
    expect(drillReadout(blade, holes, planDrill(blade, holes, 0.105, DOWN, 0.005))).toEqual({ work: 'Too near another hole: move 1.5 mm further from it.', count: '1 started, none through' });
    expect(drillReadout(blade, [], planDrill(blade, [], 0.001, DOWN, 0.005)).work).toBe('Too near the end of the bar');
  });

  // D1b (docs/18): a 0.9 mm dimple counted as "1 hole (0 through)", and the refusal did not say how far to move.
  it('counts through holes apart from bores only started', () => {
    const through = (atM: number) => begun(atM, 0.006), started = (atM: number) => begun(atM, 0.0009);
    expect(holeCount(blade, [])).toBe('no holes');
    expect(holeCount(blade, [started(0.1)])).toBe('1 started, none through');
    expect(holeCount(blade, [started(0.1), started(0.12), started(0.14)])).toBe('3 started, none through');
    expect(holeCount(blade, [through(0.1)])).toBe('1 through');
    expect(holeCount(blade, [through(0.1), through(0.12)])).toBe('2 through');
    expect(holeCount(blade, [through(0.1), started(0.12), started(0.14), started(0.16)])).toBe('1 through · 3 started');
  });

  it('says how far to move off a hole: 3 mm from a 5 mm hole with the 5 mm bit is 3.5 mm short', () => {
    const holes = [begun(0.1, 0.0009)];
    expect(planDrill(blade, holes, 0.103, DOWN, 0.005)).toEqual({ blocked: 'Too near another hole: move 3.5 mm further from it.' });
    // The 3 mm bit needs 1 mm less: 2.5 + 1.5 + 1.5 - 3.
    expect(planDrill(blade, holes, 0.097, DOWN, 0.003)).toEqual({ blocked: 'Too near another hole: move 2.5 mm further from it.' });
    // Moving the distance read is enough.
    expect('start' in planDrill(blade, holes, 0.103 + 0.0035, DOWN, 0.005)).toBe(true);
  });
});
