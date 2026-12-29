import { FrontSide, Mesh, MeshStandardMaterial, Raycaster, Vector3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import { FINISH } from '../src/contracts/workpiece';
import { createMeshBuffers } from '../src/forge/mesh';
import { createBilletView } from '../src/render/billetView';
import { FINISH_LOOK, FORGED_LOOK, ladderArgs, SCALE_LOOK, shadedBrightness } from '../src/render/finishLook';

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

  // Review 12: a material with a side of its own is a shader of its own, built as the first blow on the punch lands.
  it('shows its inside with the side every other metal part has', () => {
    const view = createBilletView(createMeshBuffers());
    for (const through of [true, false]) {
      view.setHoles([hole(through)]);
      const { geometry, material } = boreOf(view);
      expect((material as MeshStandardMaterial).side).toBe(FrontSide);
      const tube = new Mesh(geometry, material);
      const seen = (from: Vector3, to: Vector3) => new Raycaster(from, to.clone().sub(from).normalize()).intersectObject(tube)[0];
      const inside = new Vector3(0, 0.5, 0), beside = new Vector3(2, 0.5, 0.1);
      const wall = seen(inside, beside);
      expect(wall!.face!.normal.x, 'lit as a wall that faces the axis').toBeLessThan(-0.9);
      const normal = geometry.getAttribute('normal');
      expect(normal.getX(wall!.face!.a)).toBeLessThan(-0.7);
      // From outside only the far wall is seen, through the near one.
      expect(seen(beside, inside)!.point.x).toBeLessThan(0);
      const down = seen(new Vector3(0, -1, 0.1), new Vector3(0, 1, 0.1));
      if (through) expect(down).toBeUndefined();
      else expect(down!.face!.normal.y).toBeCloseTo(-1, 6);
    }
  });
});

// Lead review regression: the finish ladder was invisible: filed and ground faces shaded as dark as mill scale.
describe('the finish ladder', () => {
  // The smithy at the vise: dim warm lamp and fire light, a dark room to reflect.
  const lights = [
    { diffuse: 0.6, env: 0.25 },
    { diffuse: 0.3, env: 0.15 },
    { diffuse: 1.0, env: 0.4 },
  ];
  const ladder = [SCALE_LOOK, FORGED_LOOK, FINISH_LOOK[1]!, FINISH_LOOK[2]!, FINISH_LOOK[3]!];

  it('brightens at every step, scale to polished, in the smithy light', () => {
    for (const { diffuse, env } of lights) {
      const shades = ladder.map((look) => shadedBrightness(look, diffuse, env));
      for (let k = 1; k < shades.length; k++) {
        // Each step clearly brighter than the one before: at least 25 % more.
        expect(shades[k]!, `step ${k} under ${diffuse}/${env}: ${shades.map((x) => x.toFixed(3)).join(' ')}`).toBeGreaterThan(shades[k - 1]! * 1.25);
      }
    }
  });

  it('gets glossier from filed to ground to polished, and only polish is a mirror', () => {
    expect(FINISH_LOOK[1]!.roughness).toBeGreaterThan(FINISH_LOOK[2]!.roughness);
    expect(FINISH_LOOK[2]!.roughness).toBeGreaterThan(FINISH_LOOK[3]!.roughness);
    expect(FINISH_LOOK[3]!.roughness).toBeLessThan(0.1);
    expect(FINISH_LOOK[3]!.metalness).toBeGreaterThan(0.9);
    for (let k = 2; k < 4; k++) expect(FINISH_LOOK[k]!.albedo).toBeGreaterThan(FINISH_LOOK[k - 1]!.albedo);
    for (let k = 1; k < 4; k++) expect(FINISH_LOOK[k]!.envBoost).toBeGreaterThanOrEqual(FINISH_LOOK[k - 1]!.envBoost);
  });

  it('the billet shader is built from the ladder table', () => {
    const view = createBilletView(createMeshBuffers());
    const material = view.mesh.material as MeshStandardMaterial;
    const chunks = ['common', 'clipping_planes_fragment', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment',
      'normal_fragment_maps', 'emissivemap_fragment', 'lights_fragment_maps', 'opaque_fragment'];
    const shader = {
      uniforms: {}, vertexShader: ['common', 'begin_vertex', 'project_vertex'].map((c) => `#include <${c}>`).join(String.fromCharCode(10)),
      fragmentShader: chunks.map((c) => `#include <${c}>`).join(String.fromCharCode(10)),
    };
    material.onBeforeCompile(shader as never, undefined as never);
    for (const field of ['albedo', 'metalness', 'envBoost'] as const) expect(shader.fragmentShader).toContain(ladderArgs(field));
    expect(shader.fragmentShader).toContain('radiance *= evEnvBoost;');
  });
});
