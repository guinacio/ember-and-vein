/**
 * Temper colours show only on bright metal (docs/11, M5 x M6): filed, ground or polished faces and fresh cuts. On
 * mill scale or forged black the film cannot be seen, so the billet shader gates it on the face's finish.
 */
import { describe, expect, it } from 'vitest';
import type { BufferAttribute, MeshStandardMaterial } from 'three';
import { BILLET, STOCK } from '../src/contracts/constants';
import { FINISH } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { createMeshBuffers } from '../src/forge/mesh';
import { createBilletView, temperGate, temperGateGlsl, temperStrength } from '../src/render/billetView';

const N = BILLET.stations;
const R = BILLET.radial;
const CAP_EDGE = 255;

/** The GLSL twin run as JavaScript: enough of GLSL for one scalar function (float locals, clamp, max, ?:). */
function runGlsl(source: string): (finish: number, fresh: number) => number {
  const match = /float (\w+)\(float (\w+), float (\w+)\) \{([\s\S]*)\}/.exec(source);
  if (!match) throw new Error('not a float(float, float) function');
  const body = match[4]!.replace(/\bfloat\s+/g, 'const ');
  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  return new Function('clamp', 'max', `return (${match[2]}, ${match[3]}) => {${body}};`)(clamp, Math.max);
}

describe('temperGate', () => {
  it('opens on filed, ground and polished faces and on fresh cuts, and stays shut on scale and forged black', () => {
    expect(temperGate(FINISH.scale, 0)).toBe(0);
    expect(temperGate(FINISH.forged, 0)).toBe(0);
    expect(temperGate(FINISH.filed, 0)).toBe(1);
    expect(temperGate(FINISH.ground, 0)).toBe(1);
    expect(temperGate(FINISH.polished, 0)).toBe(1);
    // A cut face (the anvil's C cuts) is bright whatever its stored finish; an end cap is bright only when cut.
    expect(temperGate(FINISH.scale, 1)).toBe(1);
    expect(temperGate(-1, 0)).toBe(0);
    expect(temperGate(-1, 1)).toBe(1);
  });

  it('the shader runs the same function', () => {
    const glsl = runGlsl(temperGateGlsl);
    for (const finish of [-1, 0, 0.5, 1, 1.25, 2, 3, 4]) {
      for (const fresh of [0, 0.5, 1]) expect(glsl(finish, fresh), `finish ${finish}, fresh ${fresh}`).toBe(temperGate(finish, fresh));
    }
  });
});

describe('the billet shows temper colours only on bright metal', () => {
  /** The film strength each vertex gets: what the fragment shader computes from the interpolated attributes. */
  function film(view: ReturnType<typeof createBilletView>) {
    const attr = (name: string) => (view.mesh.geometry.getAttribute(name) as BufferAttribute).array as Float32Array;
    const finish = attr('aFinish'), fresh = attr('aFresh'), oxide = attr('aOxide');
    return Array.from(finish, (f, i) => temperStrength(oxide[i]!) * temperGate(f, fresh[i]!));
  }

  it('a blue temper shows on the faces the bench brightened and on cut faces, not on scale, forged black or caps', () => {
    const buffers = createMeshBuffers();
    const shape = forge.createStock(STOCK);
    // Anvil cuts made the faces of edge 7 fresh along the first ten stations.
    shape.cutEdges = new Uint8Array(N * R);
    for (let i = 0; i < 10; i++) shape.cutEdges[i * R + 7] = 1;
    forge.writeMesh(shape, buffers);
    const view = createBilletView(buffers);
    // Every finish on the ladder, round the outline: edge e gets level e % 5.
    const finish = new Uint8Array(N * R);
    for (let i = 0; i < N; i++) for (let e = 0; e < R; e++) finish[i * R + e] = e % 5;
    view.setFinish(finish);
    view.setTemper(new Float32Array(N).fill(0.56)); // blue
    const strength = film(view);
    let bright = 0, dull = 0;
    for (let k = 0; k < strength.length; k++) {
      const edge = buffers.vertexEdge[k]!;
      const station = buffers.vertexStation[k]!;
      const cut = buffers.fresh[k]! > 0;
      if (edge === CAP_EDGE) {
        expect(strength[k], `cap vertex ${k}`).toBe(0);
        continue;
      }
      const level = finish[station * R + edge]!;
      if (level >= FINISH.filed || cut) {
        expect(strength[k], `station ${station} edge ${edge} (level ${level}, cut ${cut})`).toBe(1);
        bright++;
      } else {
        expect(strength[k], `station ${station} edge ${edge} (level ${level})`).toBe(0);
        dull++;
      }
    }
    expect(bright).toBeGreaterThan(0);
    expect(dull).toBeGreaterThan(0);
  });

  it('fresh stock, all scale, shows no temper colour at all, however far the film has run', () => {
    const view = createBilletView(createMeshBuffers());
    for (const oxide of [0.14, 0.3, 0.56, 0.7]) {
      view.setTemper(new Float32Array(N).fill(oxide));
      expect(Math.max(...film(view)), `oxide ${oxide}`).toBe(0);
    }
  });

  it('the fragment shader gates the film on the finish and the cut, and keeps the heat fade', () => {
    const material = createBilletView(createMeshBuffers()).mesh.material as MeshStandardMaterial;
    const chunks = ['common', 'clipping_planes_fragment', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment',
      'normal_fragment_maps', 'emissivemap_fragment', 'lights_fragment_maps', 'opaque_fragment'];
    const shader = {
      uniforms: {}, vertexShader: ['common', 'begin_vertex', 'project_vertex'].map((c) => `#include <${c}>`).join('\n'),
      fragmentShader: chunks.map((c) => `#include <${c}>`).join('\n'),
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('float ev_temperGate(float finish, float fresh)');
    expect(shader.fragmentShader).toContain(
      'float temperT = ev_temperStrength(vOxide) * ev_temperGate(vFinish, vFresh) * (1.0 - smoothstep(600.0, 900.0, vTempK));',
    );
    // The film is mixed in, and lowers the roughness, through temperT alone.
    expect(shader.fragmentShader.match(/ev_temperColour\(vOxide\)/g)).toHaveLength(1);
    expect(shader.fragmentShader).toContain('mix(diffuseColor.rgb, ev_temperColour(vOxide) * 0.85, temperT * 0.85)');
    expect(shader.fragmentShader).toContain('roughnessFactor -= 0.15 * temperT * roughnessFactor;');
    // The finish and the cut reach the fragment shader.
    expect(shader.vertexShader).toContain('vFinish = aFinish');
    expect(shader.vertexShader).toContain('vFresh = aFresh');
  });
});
