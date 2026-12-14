/** docs/18 G4: sparks with a direction stream that way, as off a grinding wheel's rim; without one they pop up. */
import { describe, expect, it } from 'vitest';
import { Group, Vector3, type InstancedBufferGeometry, type Mesh } from 'three';
import { createEffects } from '../src/world/effects';

/** Spark positions after one short update following a burst at (0, 1, 0). */
function burst(direction?: Vector3): Vector3[] {
  const parent = new Group();
  const fx = createEffects(parent, { x: 5, y: 0, z: 5 });
  fx.burstSparks(new Vector3(0, 1, 0), 30, 1600, direction);
  fx.update(0.05, 0, 0, 300, 0, 0);
  const mesh = parent.getObjectByName('fx:sparks') as Mesh<InstancedBufferGeometry>;
  const pos = mesh.geometry.getAttribute('iPos');
  return Array.from({ length: mesh.geometry.instanceCount }, (_, i) => new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
}

describe('grinding sparks', () => {
  it('stream along the direction given, whatever its length', () => {
    for (const direction of [new Vector3(0, 0, 1), new Vector3(0, 0, 3)]) {
      const sparks = burst(direction);
      expect(sparks).toHaveLength(30);
      for (const p of sparks) {
        const moved = p.clone().sub(new Vector3(0, 1, 0));
        // Mostly along +Z, fanned a little, and not yet fallen far.
        expect(moved.z).toBeGreaterThan(0.08);
        expect(Math.hypot(moved.x, moved.y)).toBeLessThan(moved.z * 0.35);
      }
    }
  });

  it('without a direction pop up and scatter, as before', () => {
    const sparks = burst();
    expect(sparks).toHaveLength(30);
    expect(sparks.every((p) => p.y > 1)).toBe(true);
    expect(sparks.some((p) => p.z < 0)).toBe(true);
  });
});
