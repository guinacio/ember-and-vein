/** Bench removal (M6): files, stones and the grindstone clip to predictable planes; the saw severs exactly. */
import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { FRESH_FACET } from '../src/contracts/station';
import { forge } from '../src/forge';
import {
  abrade, bevelsMeet, edgeThickness, edgeWidth, extentAlong, flatWidth, MEET_FLAT_M, sever, stationAt, stationsIn, supportOf, toolNormal,
  workedEdge,
} from '../src/forge/bench';
import { at, sectionArea } from '../src/forge/shape';

const N = BILLET.stations;
const R = BILLET.radial;
const deg = (d: number) => (d * Math.PI) / 180;

/** Every outline point of station i in the bar frame. */
const points = (shape: ReturnType<typeof forge.createStock>, i: number) =>
  Array.from({ length: R }, (_, j) => [shape.section[at(i, j)]! + shape.offset[2 * i]!, shape.section[at(i, j) + 1]! + shape.offset[2 * i + 1]!] as const);

/** Strokes at one tool angle over one band, as a file or the wheel would take them. */
function strokes(count: number, tiltRad: number, opts: { rollRad?: number; fromM?: number; toM?: number; depthM?: number; minEdgeM?: number } = {}) {
  let shape = forge.createStock(STOCK);
  const [nu, nv] = toolNormal(opts.rollRad ?? 0, tiltRad);
  let last = null as ReturnType<typeof abrade> | null;
  for (let k = 0; k < count; k++) {
    last = abrade(shape, { fromM: opts.fromM ?? 0.12, toM: opts.toM ?? 0.14, nu, nv, depthM: opts.depthM ?? 0.0006, minEdgeM: opts.minEdgeM ?? 0 });
    shape = last.shape;
  }
  return { shape, last: last!, nu, nv };
}

describe('tool normal', () => {
  it('points up at roll 0, across when tilted 90°, and follows the roll', () => {
    const close = (a: number[], b: number[]) => a.forEach((x, k) => expect(x).toBeCloseTo(b[k]!, 12));
    close(toolNormal(0, 0), [0, 1]);
    close(toolNormal(0, deg(90)), [1, 0]);
    close(toolNormal(Math.PI / 2, 0), [-1, 0]);
    close(toolNormal(Math.PI / 2, deg(90)), [0, 1]);
  });
});

describe('abrade', () => {
  it('a filed bevel converges to the predicted plane, and its new face lies on it', () => {
    const tilt = deg(35);
    const { shape, last, nu, nv } = strokes(12, tilt);
    // The predicted plane: the stock corner's height along n, less 12 bites.
    const stock = forge.createStock(STOCK);
    const predicted = supportOf(stock, 20, nu, nv) - 12 * 0.0006;
    expect(last.limitM).toBeCloseTo(predicted, 7);
    const band = stationsIn(shape, 0.12, 0.14).map((b) => b.station);
    expect(band.length).toBeGreaterThan(2);
    for (const i of band) {
      // Nothing of the station is above the plane, and the facet touches it.
      expect(supportOf(shape, i, nu, nv)).toBeCloseTo(predicted, 6);
      const onPlane = points(shape, i).filter(([u, v]) => Math.abs(u * nu + v * nv - predicted) < 1e-6);
      expect(onPlane.length).toBeGreaterThanOrEqual(2);
    }
    // Outside the band nothing changed.
    const outside = stationAt(shape, 0.05);
    expect(shape.section.subarray(at(outside, 0), at(outside + 1, 0))).toEqual(stock.section.subarray(at(outside, 0), at(outside + 1, 0)));
  });

  it('removes exactly the corner the plane cuts off', () => {
    const tilt = deg(45);
    const { shape, nu, nv } = strokes(10, tilt);
    const stock = forge.createStock(STOCK);
    // A 45° plane across a square corner removes a right triangle with legs h·√2, h = depth below the corner.
    const h = 10 * 0.0006;
    const triangle = h * h;
    for (const i of stationsIn(shape, 0.12, 0.14).map((b) => b.station)) {
      expect(sectionArea(stock.section, i) - sectionArea(shape.section, i)).toBeCloseTo(triangle, 10);
    }
    const band = stationsIn(shape, 0.12, 0.14);
    const ds = band.reduce((sum, b) => sum + shape.ds[b.station]!, 0);
    expect(forge.volumeM3(stock) - forge.volumeM3(shape)).toBeCloseTo(triangle * ds, 12);
    expect(nu).toBeCloseTo(Math.SQRT1_2, 12);
    expect(nv).toBeCloseTo(Math.SQRT1_2, 12);
  });

  it('marks the face the tool left as fresh in slots, and leaves cutEdges alone', () => {
    const { last } = strokes(1, deg(30));
    const i = last.touched[0]!;
    const fresh = Array.from(last.slots.subarray(i * R, (i + 1) * R)).filter((s) => s === FRESH_FACET);
    expect(fresh.length).toBeGreaterThan(0);
    expect(last.shape.cutEdges).toBeUndefined();
    expect(Array.from(last.source)).toEqual(Array.from({ length: N }, (_, k) => k));
    // Untouched stations keep their edges in place.
    expect(Array.from(last.slots.subarray(0, R))).toEqual(Array.from({ length: R }, (_, s) => s));
  });

  it('keeps the material in place: recentring moves the offset with the centroid', () => {
    const { shape } = strokes(6, 0);
    const i = stationsIn(shape, 0.12, 0.14)[0]!.station;
    // Filing the top face leaves the bottom face where it was.
    const bottom = Math.min(...points(shape, i).map(([, v]) => v));
    expect(bottom).toBeCloseTo(-STOCK.thicknessM / 2, 7);
  });

  it('refuses to take an edge below the tool limit', () => {
    // Two bevels from either side make an edge; a file stops at 0.5 mm.
    let shape = forge.createStock({ ...STOCK, thicknessM: 0.004 });
    for (let k = 0; k < 400; k++) {
      for (const tilt of [deg(80), deg(100)]) {
        const [nu, nv] = toolNormal(0, tilt);
        shape = abrade(shape, { fromM: 0.12, toM: 0.14, nu, nv, depthM: 0.0002, minEdgeM: 0.0005 }).shape;
      }
    }
    const i = stationAt(shape, 0.13);
    const width = edgeWidth(shape.section, i).widthM;
    expect(width).toBeGreaterThanOrEqual(0.0005 - 1e-9);
    expect(width).toBeLessThan(0.0012);
    const [nu, nv] = toolNormal(0, deg(80));
    const again = abrade(shape, { fromM: 0.12, toM: 0.14, nu, nv, depthM: 0.0002, minEdgeM: 0.0005 });
    expect(again.limited).toContain(i);
  });

  it('does nothing with no depth or an empty band', () => {
    const stock = forge.createStock(STOCK);
    expect(abrade(stock, { fromM: 0.1, toM: 0.12, nu: 0, nv: 1, depthM: 0, minEdgeM: 0 }).removedM3).toBe(0);
    expect(abrade(stock, { fromM: 0.5, toM: 0.6, nu: 0, nv: 1, depthM: 0.001, minEdgeM: 0 }).removedM3).toBe(0);
  });
});

describe('edge width', () => {
  it('reads a square corner as 1 mm', () => {
    expect(edgeWidth(forge.createStock(STOCK).section, 0).widthM).toBeCloseTo(0.001, 6);
  });
});

describe('sever', () => {
  it('keeps the tang side with exact volume and a trimmed tip', () => {
    const stock = forge.createStock(STOCK);
    const out = sever(stock, 0.2, 'tang');
    if ('blocked' in out) throw new Error(out.blocked);
    expect(forge.lengthM(out.shape)).toBeCloseTo(0.2, 6);
    expect(out.keptM).toBeCloseTo(0.2, 9);
    expect(forge.volumeM3(out.shape) + out.removedM3).toBeCloseTo(forge.volumeM3(stock), 12);
    expect(out.shape.trimmed).toBe(true);
    expect(out.source[0]).toBe(0);
    expect(out.source[N - 1]).toBe(stationAt(stock, 0.2));
  });

  it('keeps the tip side, with station 0 at the new end', () => {
    const stock = forge.createStock(STOCK);
    const out = sever(stock, 0.07, 'tip');
    if ('blocked' in out) throw new Error(out.blocked);
    expect(forge.lengthM(out.shape)).toBeCloseTo(0.23, 6);
    expect(out.source[0]).toBe(stationAt(stock, 0.07));
    expect(out.source[N - 1]).toBe(N - 1);
    expect(forge.volumeM3(out.shape) + out.removedM3).toBeCloseTo(forge.volumeM3(stock), 12);
  });

  it('refuses a cut off the bar', () => {
    expect(sever(forge.createStock(STOCK), 0.31, 'tang')).toEqual({ blocked: 'Move the saw onto the bar', refusal: 'offBar' });
  });

  it('measures the depth a saw must go through', () => {
    expect(extentAlong(forge.createStock(STOCK), 3, 0, 1)).toBeCloseTo(STOCK.thicknessM, 7);
  });
});

// Review regressions: a tapered tip (endScale, from older pieces and saves).
describe('a tapered tip', () => {
  const tapered = () => {
    const shape = forge.createStock(STOCK);
    shape.endScale = 0.2;
    shape.endBias = [0, 0];
    return shape;
  };
  const capLowV = (shape: ReturnType<typeof tapered>) => {
    const i = BILLET.stations - 1, s = shape.endScale!;
    const centre = shape.offset[2 * i + 1]! + (1 - s) * shape.endBias![1];
    let low = Infinity;
    for (let j = 0; j < BILLET.radial; j++) low = Math.min(low, centre + s * shape.section[at(i, j) + 1]!);
    return low;
  };

  it('filing the top of the taper leaves its untouched bottom face where it was', () => {
    const shape = tapered();
    const before = capLowV(shape);
    const out = abrade(shape, { fromM: 0.295, toM: 0.3, nu: 0, nv: 1, depthM: 0.002, minEdgeM: 0 });
    expect(out.touched).toContain(BILLET.stations - 1);
    expect(capLowV(out.shape)).toBeCloseTo(before, 9);
  });

  it('refuses a saw cut inside the taper, so the kept volume stays exact', () => {
    const shape = tapered();
    const length = forge.lengthM(shape);
    expect(sever(shape, length - shape.ds[BILLET.stations - 1]! / 2, 'tang')).toEqual({ blocked: 'Saw clear of the taper', refusal: 'taper' });
    expect(sever(shape, length - shape.ds[BILLET.stations - 1]! / 2, 'tip')).toEqual({ blocked: 'Saw clear of the taper', refusal: 'taper' });
    expect('shape' in sever(shape, 0.2, 'tang')).toBe(true);
  });
});

// Lead review regression: once a station had R corners, a stroke needing one more was a silent no-op.
describe('the corner budget', () => {
  it('keeps cutting a station past R corners, dropping the flattest corner, and stays convex', () => {
    let shape = forge.createStock(STOCK);
    const i = stationAt(shape, 0.15);
    let lastRemoved = 0;
    for (let k = 0; k < 40; k++) {
      // Facets fanning around the whole section, each a little deeper than the support at its angle.
      const angle = (k * 2 * Math.PI * 7) / 40;
      const pass = abrade(shape, { fromM: 0.145, toM: 0.155, nu: Math.cos(angle), nv: Math.sin(angle), depthM: 0.0002, minEdgeM: 0 });
      expect(pass.touched, `pass ${k}`).toContain(i);
      lastRemoved = pass.removedM3;
      shape = pass.shape;
    }
    expect(lastRemoved).toBeGreaterThan(0);
    // Convex: every turn has the same sign.
    const R = BILLET.radial;
    let sign = 0;
    for (let j = 0; j < R; j++) {
      const a = at(i, j), b = at(i, (j + 1) % R), c = at(i, (j + 2) % R);
      const cross = (shape.section[b]! - shape.section[a]!) * (shape.section[c + 1]! - shape.section[b + 1]!)
        - (shape.section[b + 1]! - shape.section[a + 1]!) * (shape.section[c]! - shape.section[b]!);
      if (Math.abs(cross) < 1e-14) continue;
      if (sign === 0) sign = Math.sign(cross);
      expect(Math.sign(cross)).toBe(sign);
    }
  });
});

// Lead review regression: a saw cut keeping the tip left the new sawn tang end looking scaled.
describe('the sawn end', () => {
  it('shows bare metal at whichever end the saw made, and keeps it through an anvil trim', async () => {
    const { createMeshBuffers, writeMesh } = await import('../src/forge/mesh');
    const { createWorkpieceStore } = await import('../src/core/workpiece');
    const { planCut } = await import('../src/forge/cut');
    const capFresh = (shape: ReturnType<typeof forge.createStock>, station: number) => {
      const buffers = createMeshBuffers();
      writeMesh(shape, buffers);
      const caps: number[] = [];
      for (let k = 0; k < buffers.fresh.length; k++) {
        if (buffers.vertexEdge[k] === 255 && buffers.vertexStation[k] === station) caps.push(buffers.fresh[k]!);
      }
      return caps;
    };
    const stock = forge.createStock(STOCK);
    const tip = sever(stock, 0.05, 'tip');
    if ('blocked' in tip) throw new Error(tip.blocked);
    expect(capFresh(tip.shape, 0).every((f) => f === 1)).toBe(true);
    expect(capFresh(tip.shape, BILLET.stations - 1).every((f) => f === 0)).toBe(true);
    const tang = sever(stock, 0.25, 'tang');
    if ('blocked' in tang) throw new Error(tang.blocked);
    expect(capFresh(tang.shape, 0).every((f) => f === 0)).toBe(true);
    expect(capFresh(tang.shape, BILLET.stations - 1).every((f) => f === 1)).toBe(true);

    const store = createWorkpieceStore();
    store.remove(tip.shape, tip.source);
    const trim = planCut(store.piece().shape, 'Trim', 0.2, 0, 0.5);
    expect(trim.blocked).toBeUndefined();
    store.remove(trim.shape, trim.source, trim.slots);
    expect(capFresh(store.piece().shape, 0).every((f) => f === 1)).toBe(true);
  });
});

// Lead review regression: a fine edge A let the file keep sharpening edge B below its 0.5 mm limit.
describe('the edge limit on a double-edged blade', () => {
  it('measures the edge the tool is working, not the finest edge on the section', () => {
    // A flat blade blank, 30 x 4 mm, bevelled at 15 degrees on both faces of each edge.
    let shape = forge.createStock({ ...STOCK, widthM: 0.03, thicknessM: 0.004 });
    const i = stationAt(shape, 0.15);
    const band = { fromM: 0.14, toM: 0.16 };
    const bevel = (side: 1 | -1, minEdgeM: number, passes: number) => {
      for (let k = 0; k < passes; k++) {
        const face = k % 2 === 0 ? 1 : -1;
        // Top face at roll 0 or bottom face at roll pi, tilted toward the edge on `side` (-u or +u).
        const roll = face === 1 ? 0 : Math.PI, tilt = side * face * ((15 * Math.PI) / 180);
        const [nu, nv] = toolNormal(roll, tilt);
        shape = abrade(shape, { ...band, nu, nv, depthM: 0.0002, minEdgeM, edgeDir: workedEdge(roll, tilt) }).shape;
      }
    };
    // Edge A (-u) honed keen with no limit.
    bevel(-1, 0, 60);
    expect(edgeWidth(shape.section, i, [-1, 0]).widthM).toBeLessThan(0.0003);
    // Edge B (+u) with a file: it must stop at its 0.5 mm limit.
    expect(edgeWidth(shape.section, i, [1, 0]).widthM, 'edge B starts coarse').toBeGreaterThan(0.0008);
    bevel(1, 0.0005, 60);
    const b = edgeWidth(shape.section, i, [1, 0]).widthM;
    expect(b).toBeGreaterThanOrEqual(0.0005 - 1e-6);
    expect(b).toBeLessThan(0.0012);
  });
});

// Playtest fix R1: three players stoned or ground an edge for minutes while the readout stayed "1.00 mm blunt".
describe('the bevel readout', () => {
  const band = { fromM: 0.14, toM: 0.16 };
  const tilt = deg(15);
  /** The tool on the +u edge of a flat blank: the top face at roll 0, the bottom face at roll pi. */
  const faces = [{ roll: 0, tilt }, { roll: Math.PI, tilt: -tilt }] as const;
  const blank = () => forge.createStock({ ...STOCK, widthM: 0.03, thicknessM: 0.006 });
  /** One coarse-stone stroke (10 um) on one face. */
  const stroke = (shape: ReturnType<typeof blank>, face: (typeof faces)[number], minEdgeM = 0) => {
    const [nu, nv] = toolNormal(face.roll, face.tilt);
    return abrade(shape, { ...band, nu, nv, depthM: 0.00001, minEdgeM, edgeDir: workedEdge(face.roll, face.tilt) });
  };

  it('shows no facet on a corner the tool has not touched, and the whole edge face as the edge', () => {
    const shape = blank();
    const i = stationAt(shape, 0.15);
    expect(flatWidth(shape.section, i, ...toolNormal(0, tilt))).toBe(0);
    expect(edgeThickness(shape.section, i, workedEdge(0, tilt)!).widthM).toBeCloseTo(0.006, 6);
    // Flat on a face reads that face.
    expect(flatWidth(shape.section, i, 0, 1)).toBeCloseTo(0.03, 6);
    expect(flatWidth(shape.section, i, 1, 0)).toBeCloseTo(0.006, 6);
  });

  it('the facet grows and the edge thickness falls stroke by stroke on a stone-ground bar', () => {
    let shape = blank();
    const i = stationAt(shape, 0.15);
    const dir = workedEdge(0, tilt)!;
    expect(workedEdge(Math.PI, -tilt)![0]).toBeCloseTo(1, 12);
    const [nu, nv] = toolNormal(0, tilt);
    let facet = 0, edge = edgeThickness(shape.section, i, dir).widthM;
    const edgeAtPair: number[] = [];
    for (let pair = 1; pair <= 250; pair++) {
      for (const face of faces) shape = stroke(shape, face).shape;
      const nextFacet = flatWidth(shape.section, i, nu, nv);
      const nextEdge = edgeThickness(shape.section, i, dir).widthM;
      // Every stroke on the top face widens its facet: 10 um down the normal is 40 um of facet at 15 degrees.
      expect(nextFacet - facet, `facet at pair ${pair}`).toBeCloseTo(0.00001 / Math.tan(tilt) + 0.00001 * Math.tan(tilt), 6);
      expect(nextEdge, `edge at pair ${pair}`).toBeLessThanOrEqual(edge + 1e-9);
      // Once the bevels reach 0.5 mm behind the edge face (13 strokes), every pair thins the edge there.
      if (pair > 14) expect(edge - nextEdge, `edge at pair ${pair}`).toBeGreaterThan(0.00001);
      facet = nextFacet;
      edge = nextEdge;
      edgeAtPair[pair] = nextEdge;
    }
    expect(facet).toBeCloseTo(0.01, 4);
    expect(edgeAtPair[50]!).toBeCloseTo(0.005233, 5);
    expect(edgeAtPair[100]!).toBeCloseTo(0.004197, 5);
    expect(edgeAtPair[250]!).toBeCloseTo(0.001092, 5);
    // What the readout used to show: the other corners are still square, so the finest chord has not moved.
    expect(edgeWidth(shape.section, i).widthM).toBeCloseTo(0.001, 5);
  });

  it('the bevels meet once: the flat on the edge closes on one stroke, and the stone still stops at its limit', () => {
    let shape = blank();
    const i = stationAt(shape, 0.15);
    const dir = workedEdge(0, tilt)!;
    const met: number[] = [];
    let limited = 0;
    for (let k = 0; k < 700; k++) {
      const pass = stroke(shape, faces[k % 2]!, 0.0003);
      if (bevelsMeet(shape.section, pass.shape.section, i, dir)) met.push(k);
      if (pass.limited.includes(i)) limited++;
      shape = pass.shape;
    }
    expect(met).toHaveLength(1);
    expect(limited).toBeGreaterThan(0);
    expect(flatWidth(shape.section, i, dir[0], dir[1])).toBeLessThanOrEqual(MEET_FLAT_M);
    // The coarse stone's limit is on the narrowest chord toward the edge, as before.
    const width = edgeWidth(shape.section, i, dir).widthM;
    expect(width).toBeGreaterThanOrEqual(0.0003 - 1e-6);
    expect(width).toBeLessThan(0.00035);
    expect(edgeThickness(shape.section, i, dir).widthM).toBeCloseTo(width, 6);
  });

  it('measures a section too thin for the 0.5 mm chord by its whole thickness', () => {
    const shape = forge.createStock({ ...STOCK, widthM: 0.0008, thicknessM: 0.004 });
    expect(edgeThickness(shape.section, 5, [1, 0]).widthM).toBeCloseTo(0.004, 6);
  });
});
