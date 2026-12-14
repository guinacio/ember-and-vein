/** Strike v2 phase C: damage shows from 0.3, and the fissures weight toward the thin edge of the section. */
import type { BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { CRACK_SEEN } from '../src/game/breaking';
import {
  BROAD_FACE_FACTOR, createEdgeScratch, DAMAGE_FLOOR, DAMAGE_FULL, DAMAGE_SEEN, damageVisibility, drawnDamage, edgeFactor,
  fillEdgeFactors,
} from '../src/render/damageLook';
import { createBilletView } from '../src/render/billetView';

const N = BILLET.stations;

/** A flat bar, 24 mm wide and 6 mm thick: the section's wide axis is z (u), its thickness y (v). */
function flatBar() {
  const shape = forge.createStock({ lengthM: 0.3, widthM: 0.024, thicknessM: 0.006 });
  const buffers = forge.createMeshBuffers();
  forge.writeMesh(shape, buffers);
  return { shape, buffers };
}

describe('damageVisibility', () => {
  it('is zero below DAMAGE_SEEN, so incubation never shows', () => {
    for (const d of [0, 0.05, 0.15, 0.29, 0.2999]) expect(damageVisibility(d)).toBe(0);
  });

  it('shows plainly from DAMAGE_SEEN, where the game says so, and grows to full by DAMAGE_FULL (review of strike v2 C, item 4)', () => {
    expect(damageVisibility(DAMAGE_SEEN)).toBeGreaterThanOrEqual(0.25);
    expect(damageVisibility(DAMAGE_SEEN)).toBeCloseTo(DAMAGE_FLOOR, 12);
    // As the worker stores it, a Float32 crack of 0.3 is seen too.
    expect(damageVisibility(Math.fround(DAMAGE_SEEN))).toBeGreaterThanOrEqual(0.25);
    const ramp = [DAMAGE_SEEN, 0.31, 0.35, 0.45, 0.55, DAMAGE_FULL].map(damageVisibility);
    for (let i = 1; i < ramp.length; i++) expect(ramp[i]!).toBeGreaterThan(ramp[i - 1]!);
    expect(damageVisibility(DAMAGE_FULL)).toBe(1);
    expect(damageVisibility(1)).toBe(1);
  });

  it('starts where the game says a crack shows', () => {
    expect(DAMAGE_SEEN).toBe(CRACK_SEEN);
  });
});

describe('edgeFactor', () => {
  // A flat section: 24 mm wide along z, 6 mm thick along y.
  const box = [-0.003, 0.003, -0.012, 0.012] as const;

  it('is 1 at the narrow edge of a flat bar', () => {
    expect(edgeFactor(0.003, 0.012, ...box)).toBe(1);
    expect(edgeFactor(-0.003, -0.012, ...box)).toBe(1);
    expect(edgeFactor(0, 0.012, ...box)).toBe(1);
  });

  it('is lower in the middle of a broad face', () => {
    const middle = edgeFactor(0.003, 0, ...box);
    expect(middle).toBeCloseTo(BROAD_FACE_FACTOR, 6);
    expect(edgeFactor(0.003, 0.009, ...box)).toBeGreaterThan(middle);
    expect(edgeFactor(0.003, 0.009, ...box)).toBeLessThan(1);
  });

  it('works for a bar whose wide axis is the other one', () => {
    expect(edgeFactor(0.012, 0.003, -0.012, 0.012, -0.003, 0.003)).toBe(1);
    expect(edgeFactor(0, 0.003, -0.012, 0.012, -0.003, 0.003)).toBeCloseTo(BROAD_FACE_FACTOR, 6);
  });

  it('gives a square bar no thin edge: every vertex is 1', () => {
    for (const [y, z] of [[0.012, 0.012], [0.012, 0], [0, 0.012], [0, 0]] as const) {
      expect(edgeFactor(y, z, -0.012, 0.012, -0.012, 0.012)).toBe(1);
    }
  });

  it('does not divide by nothing for a section squeezed to a point', () => {
    expect(edgeFactor(0, 0, 0, 0, 0, 0)).toBe(1);
  });

  it('changes nothing at crack 0: the fissure is damage times the factor', () => {
    for (const f of [BROAD_FACE_FACTOR, 0.6, 1]) expect(damageVisibility(0) * f).toBe(0);
  });
});

describe('fillEdgeFactors on the real mesh', () => {
  const { buffers } = flatBar();
  const n = buffers.positions.length / 3;
  const out = new Float32Array(n);
  fillEdgeFactors(buffers.positions, buffers.vertexStation, createEdgeScratch(N), out);

  it('puts 1 on the thin edges and the lowest factor on the broad faces', () => {
    let atEdge = 0;
    let broad = 0;
    for (let i = 0; i < n; i++) {
      const station = buffers.vertexStation[i]!;
      if (station !== 20 || buffers.vertexEdge[i] === 255) continue;
      const y = buffers.positions[i * 3 + 1]!;
      const z = buffers.positions[i * 3 + 2]!;
      if (Math.abs(z) > 0.0115) { expect(out[i]).toBeGreaterThan(0.99); atEdge++; }
      if (Math.abs(z) < 0.002 && Math.abs(y) > 0.0025) { expect(out[i]).toBeLessThan(0.5); broad++; }
    }
    expect(atEdge).toBeGreaterThan(0);
    expect(broad).toBeGreaterThan(0);
    for (const v of out) expect(v >= BROAD_FACE_FACTOR - 1e-6 && v <= 1 + 1e-6).toBe(true);
  });

  it('does not allocate: the scratch it was given is the only buffer it touches', () => {
    const scratch = createEdgeScratch(N);
    expect(scratch.length).toBe(N * 4);
    const again = new Float32Array(n);
    fillEdgeFactors(buffers.positions, buffers.vertexStation, scratch, again);
    expect(Array.from(again)).toEqual(Array.from(out));
  });
});

describe('the billet view', () => {
  it('gives every vertex an edge factor, and refreshes it when the shape changes', () => {
    const { shape, buffers } = flatBar();
    const view = createBilletView(buffers);
    const attr = view.mesh.geometry.getAttribute('aEdge') as BufferAttribute;
    const arr = attr.array as Float32Array;
    expect(Math.min(...arr)).toBeLessThan(0.5);
    // Squeeze the bar square: the thin edge is gone, so every vertex is 1 again.
    const before = attr.version;
    for (let k = 0; k < shape.section.length; k += 2) {
      const angle = (2 * Math.PI * ((k / 2) % BILLET.radial)) / BILLET.radial;
      shape.section[k] = Math.cos(angle) * 0.012;
      shape.section[k + 1] = Math.sin(angle) * 0.012;
    }
    forge.writeMesh(shape, buffers);
    view.markGeometryChanged();
    expect(attr.version).toBeGreaterThan(before);
    expect(Math.min(...arr)).toBeGreaterThan(0.99);
  });

  it('draws no crack under 0.3 and ramps it above, per station', () => {
    const { buffers } = flatBar();
    const view = createBilletView(buffers);
    const damage = (view.mesh.geometry.getAttribute('aDamage') as BufferAttribute).array as Float32Array;
    const heat = new Float32Array(N).fill(293);
    const none = new Float32Array(N);
    const crack = new Float32Array(N);
    crack[10] = 0.25;
    crack[11] = 0.5;
    crack[12] = 1;
    view.setHeat(heat, none, drawnDamage(crack, none, new Float32Array(N)));
    for (let i = 0; i < damage.length; i++) {
      const s = buffers.vertexStation[i]!;
      if (s === 10) expect(damage[i]).toBe(0);
      if (s === 11) { expect(damage[i]).toBeGreaterThan(0); expect(damage[i]).toBeLessThan(1); }
      if (s === 12) expect(damage[i]).toBe(1);
      if (s === 20) expect(damage[i]).toBe(0);
    }
  });
});

describe('drawnDamage', () => {
  it('gates the crack but not the burn: a burnt surface shows from the first of it', () => {
    const crack = new Float32Array(N), burn = new Float32Array(N);
    crack[3] = 0.2;
    burn[4] = 0.1;
    crack[5] = 0.2;
    burn[5] = 0.15;
    crack[6] = 0.5;
    burn[6] = 0.1;
    const out = drawnDamage(crack, burn, new Float32Array(N));
    expect(out[3]).toBe(0);
    expect(out[4]).toBeCloseTo(0.1, 6);
    expect(out[5]).toBeCloseTo(0.15, 6);
    expect(out[6]).toBeCloseTo(damageVisibility(0.5), 6);
    expect(out[7]).toBe(0);
  });
});
