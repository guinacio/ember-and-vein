import { Mesh, Raycaster, Vector3, type BufferAttribute } from 'three';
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

// Review regressions: bore tubes must never catch the reticle's ray, and a blind hole has a floor.
describe('hole bores', () => {
  const boreOf = (view: ReturnType<typeof createBilletView>) => view.mesh.children.find((c) => c.name === 'billet:bore0') as Mesh;
  const hole = (through: boolean) => ({ entry: [0.1, 0.003, 0] as [number, number, number], axis: [0, -1, 0] as [number, number, number], radiusM: 0.0025, depthM: 0.006, through });

  it('a ray through the wall of a used bore never hits it', () => {
    const view = createBilletView(createMeshBuffers());
    view.setHoles([hole(true)]);
    view.mesh.updateMatrixWorld(true);
    // Across the bar at the hole's mid-depth: through both walls of the bore.
    const ray = new Raycaster(new Vector3(0.1, 0, -0.5), new Vector3(0, 0, 1), 0, 2);
    const bore = boreOf(view);
    expect(bore.visible).toBe(true);
    // The same tube with three's default raycast is hit by this ray: the ray does cross the wall.
    const control = new Mesh(bore.geometry, bore.material);
    control.matrixWorld.copy(bore.matrixWorld);
    expect(ray.intersectObject(control, false).length).toBeGreaterThan(0);
    expect(ray.intersectObject(view.mesh, true).filter((hit) => hit.object.name.startsWith('billet:bore'))).toEqual([]);
  });

  it('a blind hole gets a floored tube, a through hole an open one', () => {
    const view = createBilletView(createMeshBuffers());
    view.setHoles([hole(false)]);
    const floored = boreOf(view).geometry;
    expect(floored.name).toBe('bore:floored');
    // The floor's centre sits at the bottom of the bore (the tube's +Y end).
    const pos = floored.getAttribute('position');
    expect(Array.from({ length: pos.count }, (_, k) => [pos.getX(k), pos.getY(k), pos.getZ(k)]))
      .toContainEqual([0, 1, 0]);
    view.setHoles([hole(true)]);
    expect(boreOf(view).geometry.name).toBe('bore:open');
  });
});
