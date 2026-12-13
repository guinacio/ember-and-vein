import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletMeshBuffers, BilletShape } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { fit, guideBounds, guideEndScale, guideEndShift, press } from '../src/forge/patterns';
import { meanArea, recentre, sectionArea, sectionScale } from '../src/forge/shape';

const N = BILLET.stations;

function hotState(): BilletMaterialState {
  return {
    surfaceK: new Float32Array(N).fill(1273),
    coreK: new Float32Array(N).fill(1273),
    workHardening: new Float32Array(N),
  };
}

function forged(): BilletShape {
  const shape = forge.createStock(STOCK);
  const state = hotState();
  for (let k = 0; k < 40; k++) {
    const len = forge.lengthM(shape);
    forge.applyStrike(shape, state, { atM: len * (0.6 + 0.4 * ((k * 3) % 8) / 8), rollRad: k % 2 ? 0.3 : 0.3 + Math.PI / 2, energyJ: 70, hammer: k % 4 ? 'face' : 'peen' }, STOCK.carbonPct);
  }
  return shape;
}

function vec(arr: Float32Array, i: number): [number, number, number] {
  return [arr[i * 3]!, arr[i * 3 + 1]!, arr[i * 3 + 2]!];
}

function checkMesh(shape: BilletShape, buf: BilletMeshBuffers): void {
  const vCount = buf.positions.length / 3;
  expect(buf.normals.length).toBe(buf.positions.length);
  expect(buf.vertexStation.length).toBe(vCount);
  expect(buf.indices.length % 3).toBe(0);
  for (const i of buf.indices) expect(i).toBeLessThan(vCount);
  for (const s of buf.vertexStation) expect(s).toBeLessThan(N);

  let minX = Infinity;
  let maxX = -Infinity;
  for (let v = 0; v < vCount; v++) {
    const [x, y, z] = vec(buf.positions, v);
    expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    const n = vec(buf.normals, v);
    expect(Math.hypot(...n)).toBeCloseTo(1, 5);
  }
  expect(minX).toBe(0);
  expect(maxX).toBeCloseTo(forge.lengthM(shape), 6);

  // Outward winding: for a convex section, each face normal points away from the displaced local centre
  // (side faces) or out of the end (caps). Vertex normals agree with their faces.
  const L = forge.lengthM(shape);
  for (let t = 0; t < buf.indices.length; t += 3) {
    const ia = buf.indices[t]!, ib = buf.indices[t + 1]!, ic = buf.indices[t + 2]!;
    const a = vec(buf.positions, ia), b = vec(buf.positions, ib), c = vec(buf.positions, ic);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const fn = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const len = Math.hypot(fn[0]!, fn[1]!, fn[2]!);
    expect(len).toBeGreaterThan(0);
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    const isCap = a[0] === b[0] && b[0] === c[0] && (a[0] === 0 || Math.abs(a[0] - L) < 1e-6) && Math.abs(fn[0]!) / len > 0.999;
    if (isCap) {
      expect(Math.sign(fn[0]!)).toBe(cx < L / 2 ? -1 : 1);
    } else {
      const centre = (axis: number) => (
        shape.offset[2 * buf.vertexStation[ia]! + axis]! +
        shape.offset[2 * buf.vertexStation[ib]! + axis]! +
        shape.offset[2 * buf.vertexStation[ic]! + axis]!
      ) / 3;
      expect(fn[1]! * (cy - centre(1)) + fn[2]! * (cz - centre(0))).toBeGreaterThan(0);
    }
    for (const i of [ia, ib, ic]) {
      const n = vec(buf.normals, i);
      expect((n[0] * fn[0]! + n[1] * fn[1]! + n[2] * fn[2]!) / len, `triangle ${t/3}, vertex ${i}`).toBeGreaterThan(0.5);
    }
  }
}

describe('forge mesh', () => {
  it('matches the assisted outline in both views and retains a closed tapered cap', () => {
    const shape = forge.createStock(STOCK);
    const original = forge.volumeM3(shape);
    for (let i = 0; i < N; i++) {
      const volume = meanArea(shape, i) * shape.ds[i];
      press(shape, 'Knife', i, 10);
      recentre(shape.section, i);
      shape.ds[i] = volume / meanArea(shape, i);
    }
    expect(fit(shape, 'Knife')).toBeCloseTo(1, 5);
    expect(forge.volumeM3(shape) / original).toBeCloseTo(1, 6);
    const buf = forge.createMeshBuffers();
    forge.writeMesh(shape, buf);
    checkMesh(shape, buf);
    const end = guideEndScale('Knife');
    expect(sectionScale(shape, 0)).toBeCloseTo(end);
    expect(sectionScale(shape, shape.ds[N-1] / 2)).toBeCloseTo((1 + end) / 2);
    const summary = forge.summarize(shape);
    expect(summary.area[N-1]).toBeCloseTo(sectionArea(shape.section, N-1) * (1 + end + end*end) / 3, 9);
    for (const roll of [0, Math.PI/2, Math.PI, -.78]) {
      const s = Math.sin(roll), c = Math.cos(roll);
      for (const i of [0, 22, 31, N-2, N-1]) {
        const guide = guideBounds('Knife', i, s, c);
        const coords: number[] = [], cap: number[] = [];
        buf.vertexStation.forEach((station, v) => {
          if (i !== station) return;
          const [x, y, z] = vec(buf.positions, v);
          (x > forge.lengthM(shape)-1e-6 ? cap : coords).push(y*c - z*s);
        });
        expect(Math.max(...coords)).toBeCloseTo(guide.max, 6);
        expect(Math.min(...coords)).toBeCloseTo(guide.min, 6);
        if (i === N-1) {
          expect(Math.max(...cap)).toBeCloseTo(guide.max * end + guideEndShift('Knife',s), 6);
          expect(Math.min(...cap)).toBeCloseTo(guide.min * end + guideEndShift('Knife',s), 6);
        }
      }
    }
    const cut = planCut(shape, 'Trim', forge.lengthM(shape)-.001, 0, .5);
    expect(cut.blocked).toBeUndefined();
    expect(cut.shape.endScale).toBeUndefined();
    expect(cut.removed).toBeCloseTo(shape.ds[N-1]*summary.area[N-1], 9);
  });
  it('keeps valid caps, winding and creases through successive edits', () => {
    const buf = forge.createMeshBuffers();
    const bevel = planCut(forge.createStock(STOCK), 'Bevel', .165, 0, .725);
    const slope = planCut(bevel.shape, 'Slope', .23, 0, .92);
    const trim = planCut(slope.shape, 'Trim', .28, 0, .5);
    for (const p of [bevel, slope, trim]) {
      expect(p.blocked).toBeUndefined();
      forge.writeMesh(p.shape,buf);
      checkMesh(p.shape,buf);
    }
  });
  it('has fixed counts and valid stock geometry', () => {
    const buf = forge.createMeshBuffers();
    const shape = forge.createStock(STOCK);
    forge.writeMesh(shape, buf);
    console.info(`mesh: ${buf.positions.length / 3} vertices, ${buf.indices.length} indices`);
    expect(buf.positions.length / 3).toBeLessThan(65536);
    checkMesh(shape, buf);
  });

  it('stock flats are crisp: corner vertices split, mid-side vertices shared', () => {
    const buf = forge.createMeshBuffers();
    const shape = forge.createStock(STOCK);
    forge.writeMesh(shape, buf);
    const flat = new Set<string>();
    for (let v = 0; v < buf.positions.length / 3; v++) {
      const [nx, ny, nz] = vec(buf.normals, v);
      flat.add(`${nx.toFixed(4)},${ny.toFixed(4)},${nz.toFixed(4)}`);
    }
    // Only the four side flats and two caps: no rounded-corner normals.
    expect([...flat].sort()).toEqual(
      ['-1.0000,0.0000,0.0000', '1.0000,0.0000,0.0000', '0.0000,1.0000,0.0000', '0.0000,-1.0000,0.0000', '0.0000,0.0000,1.0000', '0.0000,0.0000,-1.0000'].sort(),
    );
  });

  it('stays valid after forging, without reallocating', () => {
    const buf = forge.createMeshBuffers();
    const { positions, normals, indices, vertexStation } = buf;
    const indicesCopy = new Uint16Array(indices);
    const shape = forged();
    forge.writeMesh(shape, buf);
    expect(buf.positions).toBe(positions);
    expect(buf.normals).toBe(normals);
    expect(buf.vertexStation).toBe(vertexStation);
    expect(buf.indices).toEqual(indicesCopy);
    checkMesh(shape, buf);
  });

  it('maps vertices to stations along the bar', () => {
    const buf = forge.createMeshBuffers();
    const shape = forged();
    forge.writeMesh(shape, buf);
    let x = 0;
    const bounds: [number, number][] = [];
    for (let i = 0; i < N; i++) {
      bounds.push([x, x + shape.ds[i]!]);
      x += shape.ds[i]!;
    }
    for (let v = 0; v < buf.vertexStation.length; v++) {
      const [lo, hi] = bounds[buf.vertexStation[v]!]!;
      const px = buf.positions[v * 3]!;
      expect(px).toBeGreaterThanOrEqual(lo - 1e-6);
      expect(px).toBeLessThanOrEqual(hi + 1e-6);
    }
  });
});

describe('one-sided impacts', () => {
  // Read back the actual rendered ring, including the displaced centre.
  function bounds(shape: BilletShape, station: number, roll: number) {
    const mesh = forge.createMeshBuffers();
    forge.writeMesh(shape, mesh);
    const heights: number[] = [];
    mesh.vertexStation.forEach((s, vertex) => {
      if (s !== station) return;
      const [, y, z] = vec(mesh.positions, vertex);
      heights.push(y * Math.cos(roll) - z * Math.sin(roll));
    });
    return { low: Math.min(...heights), high: Math.max(...heights) };
  }

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2, .37])('pins the supported face at roll %f', (rollRad) => {
    const bar = forge.createStock(STOCK);
    const volume = forge.volumeM3(bar);
    const before = bounds(bar, 38, rollRad);
    for (let blow = 0; blow < 3; blow++) {
      forge.applyStrike(bar, hotState(), { atM: .24, rollRad, energyJ: 90, hammer: 'face' }, STOCK.carbonPct);
    }
    const after = bounds(bar, 38, rollRad);
    expect(after.low).toBeCloseTo(before.low, 8);
    expect(after.high).toBeLessThan(before.high - .001);
    expect(forge.volumeM3(bar) / volume).toBeCloseTo(1, 6);
    expect(bounds(bar, 0, rollRad)).toEqual(before);
  });

  it('preserves the first dent when the opposite face is struck after a flip', () => {
    const bar = forge.createStock(STOCK);
    const hit = (rollRad: number) => forge.applyStrike(bar, hotState(),
      { atM: .24, rollRad, energyJ: 90, hammer: 'peen' }, STOCK.carbonPct);
    hit(0);
    const first = bounds(bar, 38, 0);
    hit(Math.PI);
    const second = bounds(bar, 38, 0);
    expect(first.high).toBeLessThan(STOCK.thicknessM / 2);
    expect(second.high).toBeCloseTo(first.high, 8);
    expect(second.low).toBeGreaterThan(first.low);
  });

  it('centres assisted changes on the end cap even if the player never turns the bar', () => {
    const bar = forge.createStock(STOCK);
    const before = bounds(bar, N - 1, 0);
    forge.applyStrike(bar, hotState(), {
      atM: .30, rollRad: 0, energyJ: 90, hammer: 'face', pattern: 'Spatula',
    }, STOCK.carbonPct);
    const after = bounds(bar, N - 1, 0);
    expect(after.low).toBeGreaterThan(before.low);
    expect(after.high).toBeLessThan(before.high);
    expect(after.low).toBeCloseTo(-after.high, 8);
  });

  it('keeps deliberate freehand displacement when assistance is enabled', () => {
    const bar = forge.createStock(STOCK);
    const impact = { atM: .24, rollRad: 0, energyJ: 90, hammer: 'face' } as const;
    forge.applyStrike(bar, hotState(), impact, STOCK.carbonPct);
    const before = bar.offset.slice();
    expect(Math.min(...before)).toBeLessThan(0);
    const applied = forge.applyStrike(bar, hotState(), { ...impact, pattern: 'Paddle' }, STOCK.carbonPct);
    expect(applied.peakStrain).toBeGreaterThan(0);
    expect(bar.offset).toEqual(before);
  });
});
