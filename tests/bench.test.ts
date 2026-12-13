/** Bench removal (M6): files, stones and the grindstone clip to predictable planes; the saw severs exactly. */
import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { FRESH_FACET } from '../src/contracts/station';
import { forge } from '../src/forge';
import { abrade, edgeWidth, extentAlong, sever, stationAt, stationsIn, supportOf, toolNormal } from '../src/forge/bench';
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
    expect(sever(forge.createStock(STOCK), 0.31, 'tang')).toEqual({ blocked: 'Move the saw onto the bar' });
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
    expect(sever(shape, length - shape.ds[BILLET.stations - 1]! / 2, 'tang')).toEqual({ blocked: 'Saw clear of the taper' });
    expect(sever(shape, length - shape.ds[BILLET.stations - 1]! / 2, 'tip')).toEqual({ blocked: 'Saw clear of the taper' });
    expect('shape' in sever(shape, 0.2, 'tang')).toBe(true);
  });
});
