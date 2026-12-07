import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletMeshBuffers, BilletShape } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';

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

  // Outward winding: for a convex section, each face normal points away from the spine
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
      expect(fn[1]! * cy + fn[2]! * cz).toBeGreaterThan(0);
    }
    for (const i of [ia, ib, ic]) {
      const n = vec(buf.normals, i);
      expect((n[0] * fn[0]! + n[1] * fn[1]! + n[2] * fn[2]!) / len).toBeGreaterThan(0.5);
    }
  }
}

describe('forge mesh', () => {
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
