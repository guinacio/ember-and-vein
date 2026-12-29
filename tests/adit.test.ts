import { expect, it } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import { SITE } from '../src/contracts/site';
import { buildAdit } from '../src/world/adit';

/** The smithy draws the adit from every place that looks its way, through the wall too. */
it('the adit is two draws: its lining, and all its timber sets, which stand inside it on the floor', () => {
  const meshes: Mesh[] = [];
  buildAdit().traverse((one) => void (one instanceof Mesh && meshes.push(one)));
  expect(meshes).toHaveLength(2);
  const [lining, timbers] = meshes.map((mesh) => new Box3().setFromObject(mesh)) as [Box3, Box3];
  expect(lining.clone().expandByScalar(0.01).containsBox(timbers)).toBe(true);
  expect(timbers.min.y).toBeCloseTo(SITE.adit.floorY, 6);
  const [length, height] = [lining, timbers].map((box) => box.getSize(new Vector3()));
  expect(height!.y).toBeCloseTo(SITE.adit.heightM, 6);
  // From one end to the other: no more than one spacing is without a set.
  expect(length!.x - height!.x).toBeLessThan(1.5);
});
