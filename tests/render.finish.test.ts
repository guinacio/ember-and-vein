import type { BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import { FINISH } from '../src/contracts/workpiece';
import { createMeshBuffers } from '../src/forge/mesh';
import { createBilletView } from '../src/render/billetView';

const R = BILLET.radial;

describe('billet finish attribute', () => {
  const buffers = createMeshBuffers();
  const n = buffers.positions.length / 3;

  it('maps per-edge finish onto the vertices of that edge only', () => {
    const view = createBilletView(buffers);
    const attr = view.mesh.geometry.getAttribute('aFinish') as BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < n; i++) expect(arr[i]).toBe(buffers.vertexEdge[i] === 255 ? -1 : 0);
    const before = attr.version;
    const finish = new Uint8Array(BILLET.stations * R);
    finish[5 * R + 3] = FINISH.polished;
    view.setFinish(finish);
    expect(attr.version).toBeGreaterThan(before);
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const edge = buffers.vertexEdge[i]!;
      if (edge === 255) expect(arr[i]).toBe(-1);
      else if (buffers.vertexStation[i] === 5 && edge === 3) { expect(arr[i]).toBe(4); hits++; }
      else expect(arr[i]).toBe(0);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('forge assigns one edge per side quad and none to caps', () => {
    const e = buffers.vertexEdge;
    const idx = buffers.indices;
    let sideTris = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const edges = [e[idx[t]!]!, e[idx[t + 1]!]!, e[idx[t + 2]!]!];
      if (edges.every((x) => x === 255)) continue;
      expect(edges.every((x) => x === edges[0] && x < R)).toBe(true);
      sideTris++;
    }
    expect(sideTris).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) expect(e[i] === 255 || e[i]! < R).toBe(true);
  });
});
