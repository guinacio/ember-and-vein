import { describe, expect, it } from 'vitest';
import { BufferAttribute } from 'three';
import type { BilletMeshBuffers } from '../src/contracts/billet';
import { createBilletMaterial, createBilletView, temperColour, temperGlsl, temperStrength } from '../src/render/billetView';

const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hex = (c: [number, number, number]) => c.map((v) => Math.round(srgb(v) * 255));

describe('temperColour', () => {
  it('has no tint when bright or scaled over', () => {
    expect(temperColour(0)).toBeNull();
    expect(temperColour(0.1)).toBeNull();
    expect(temperColour(1)).toBeNull();
    expect(temperStrength(0.5)).toBe(1);
  });
  it('hits the band colours', () => {
    const straw = hex(temperColour(0.14)!);
    expect(straw).toEqual([0xea, 0xdc, 0xa2]);
    expect(hex(temperColour(0.56)!)).toEqual([0x3f, 0x63, 0xad]);
  });
  it('is continuous', () => {
    let prev = temperColour(0.0001) ?? [0, 0, 0];
    for (let x = 0.0002; x <= 1; x += 0.0005) {
      const c = temperColour(x) ?? [0, 0, 0];
      for (let k = 0; k < 3; k++) expect(Math.abs(c[k]! - prev[k]!)).toBeLessThan(0.03);
      prev = c;
    }
  });
  it('generates GLSL from the same table', () => {
    expect(temperGlsl).toContain('ev_temperColour');
    expect(temperGlsl).toContain('ev_temperStrength');
  });
});

function buffers(): BilletMeshBuffers {
  return {
    positions: new Float32Array(12),
    normals: new Float32Array(12),
    indices: new Uint16Array([0, 1, 2, 1, 2, 3]),
    vertexStation: new Uint16Array([0, 0, 1, 2]),
    vertexEdge: new Uint8Array([0, 1, 0, 0]),
    fresh: new Float32Array(4),
  };
}

describe('billet setTemper', () => {
  it('fills aOxide per vertex and uploads only on change', () => {
    const view = createBilletView(buffers());
    const attr = view.mesh.geometry.getAttribute('aOxide') as BufferAttribute;
    expect(attr).toBeDefined();
    const v0 = attr.version;
    const data = new Float32Array([0.2, 0.5, 1]);
    view.setTemper(data);
    expect(Array.from(attr.array)).toEqual([0.2, 0.2, 0.5, 1].map(Math.fround));
    expect(attr.version).toBe(v0 + 1);
    view.setTemper(new Float32Array(data));
    expect(attr.version).toBe(v0 + 1);
    data[1] = 0.6;
    view.setTemper(data);
    expect(attr.version).toBe(v0 + 2);
  });

  it('patches the shader with aOxide and the film', () => {
    const { material } = createBilletMaterial();
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: [
        '#include <common>', '#include <color_fragment>', '#include <roughnessmap_fragment>',
        '#include <metalnessmap_fragment>', '#include <normal_fragment_maps>',
        '#include <emissivemap_fragment>', '#include <opaque_fragment>',
      ].join('\n'),
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('attribute float aOxide');
    expect(shader.vertexShader).toContain('vOxide = aOxide');
    expect(shader.fragmentShader).toContain('ev_temperColour(vOxide)');
  });
});
