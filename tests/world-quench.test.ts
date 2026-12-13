import { beforeAll, describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { SmithyWorld, WorldVisualState } from '../src/contracts/world';
import { createSmithy } from '../src/world';
import { HEARTH, OIL_POT, PLATE, RACK, TUB } from '../src/world/layout';

let world: SmithyWorld;
beforeAll(() => {
  world = createSmithy();
}, 60_000);

const base = (over: Partial<WorldVisualState> = {}): WorldVisualState => ({
  timeS: 1, fire01: 0, bedK: 293, airflow01: 0, bellows01: 0, boil01: 0, ...over,
});
const find = (name: string): Object3D => {
  const o = world.scene.getObjectByName(name);
  if (!o) throw new Error(`missing ${name}`);
  return o;
};

describe('quench props', () => {
  it('publishes oil, plate and magnet interactables with raycastable proxies', () => {
    for (const id of ['oil', 'plate', 'magnet'] as const) {
      const hit = world.interactables.filter((i) => i.id === id);
      expect(hit).toHaveLength(1);
      expect((hit[0].object as Mesh).isMesh).toBe(true);
    }
  });

  it('anchors the bar at the oil pot and on the plate', () => {
    const { oil, plate } = world.billetAnchors;
    for (const p of [oil.position, plate.position]) expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true);
    expect(Math.hypot(oil.position.x - OIL_POT.x, oil.position.z - OIL_POT.z)).toBeLessThan(OIL_POT.radius);
    expect(oil.position.y).toBeGreaterThan(OIL_POT.surfaceY);
    expect(plate.position.x).toBeGreaterThan(PLATE.minX);
    expect(plate.position.x).toBeLessThan(PLATE.maxX);
    expect(plate.position.y).toBeCloseTo(HEARTH.topY + 0.025, 3);
    // The plated part of the bar (from IMMERSION_FROM.plate = 0.06 m) lies over the plate, clear of the fire pot.
    const z = plate.position.z - 0.06 - 0.01;
    expect(z).toBeLessThan(PLATE.maxZ);
    expect(plate.position.x < HEARTH.pot.minX || plate.position.x > HEARTH.pot.maxX).toBe(true);
  });

  it('keeps the oil-pot collider clear of the tub and the rack', () => {
    const pot = world.colliders.find((c) => Math.abs((c.minX + c.maxX) / 2 - OIL_POT.x) < 1e-6 && Math.abs((c.minZ + c.maxZ) / 2 - OIL_POT.z) < 1e-6);
    expect(pot).toBeDefined();
    expect(pot!.minX).toBeGreaterThanOrEqual(TUB.x + 0.33);
    expect(pot!.maxZ).toBeLessThan(RACK.maxZ + 0.06 + 1); // rack collider ends at z = maxZ + 0.06; checked below
    const overlaps = (a: typeof pot & object, b: typeof pot & object) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
    for (const c of world.colliders) if (c !== pot) expect(overlaps(pot!, c)).toBe(false);
  });

  it('swings the magnet toward the smith as magnetPull01 rises', () => {
    const pivot = find('magnet:pivot');
    for (let i = 0; i < 120; i++) world.update(1 / 60, base({ timeS: 1 + i / 60, magnetPull01: 0 }));
    const rest = pivot.rotation.x;
    for (let i = 0; i < 180; i++) world.update(1 / 60, base({ timeS: 3 + i / 60, magnetPull01: 1 }));
    const pulled = pivot.rotation.x;
    expect(Math.abs(pulled - rest)).toBeGreaterThan(0.3);
    expect(pulled).toBeLessThan(rest); // rotation about -X: bottom moves to +z
  });

  it('shows the flames only while the oil flares', () => {
    const flames = [find('oil:flame0'), find('oil:flame1')];
    world.update(1 / 60, base({ flare01: 0 }));
    for (const f of flames) expect(f.visible).toBe(false);
    world.update(1 / 60, base({ flare01: 0.8 }));
    for (const f of flames) expect(f.visible).toBe(true);
    world.update(1 / 60, base({ flare01: 0 }));
    for (const f of flames) expect(f.visible).toBe(false);
  });

  it('glows the plate only when it is hot', () => {
    const mat = (find('plate:iron') as Mesh).material as MeshStandardMaterial;
    world.update(1 / 60, base({ plateK: 293 }));
    expect(mat.emissiveIntensity).toBe(0);
    world.update(1 / 60, base({ plateK: 600 }));
    expect(mat.emissiveIntensity).toBe(0);
    world.update(1 / 60, base({ plateK: 850 }));
    expect(mat.emissiveIntensity).toBeGreaterThan(0.1);
  });
});
