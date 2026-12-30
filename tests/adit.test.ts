import { expect, it } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import { SITE } from '../src/contracts/site';
import { buildAdit } from '../src/world/adit';

/** The smithy draws the adit from every place that looks its way, through the wall too. */
it('the adit is two draws: its lining, and all its timber, which stands inside it on the floor', () => {
  const meshes: Mesh[] = [];
  buildAdit().traverse((one) => void (one instanceof Mesh && meshes.push(one)));
  expect(meshes).toHaveLength(2);
  const [lining, timbers] = meshes.map((mesh) => new Box3().setFromObject(mesh)) as [Box3, Box3];
  // The boards of the roof are sawn square where the lining is cut aslant.
  expect(lining.clone().expandByScalar(0.03).containsBox(timbers)).toBe(true);
  expect(timbers.min.y).toBeCloseTo(SITE.adit.floorY, 6);
  const [length, height] = [lining, timbers].map((box) => box.getSize(new Vector3()));
  expect(height!.y).toBeCloseTo(SITE.adit.heightM, 6);
  // From one end to the other: no more than one spacing is without a set.
  expect(length!.x - height!.x).toBeLessThan(1.5);
});

it('the lining ends in the planes of the walls that go on from there: no gap on one side, no edge on the other', () => {
  const { line, widthM, linedToX } = SITE.adit, end = line.findIndex(([x]) => x === linedToX), [, z] = line[end]!;
  // The last leg goes straight in, along x.
  expect(line[end + 1]![1]).toBe(z);
  const lining = buildAdit().children[0] as Mesh, at = lining.geometry.getAttribute('position'), corner = new Vector3();
  const near = (wallZ: number) => Array.from({ length: at.count }, (_, i) => corner.fromBufferAttribute(at, i).clone())
    .filter((one) => Math.abs(one.x - linedToX) < widthM / 2 && Math.abs(one.z - wallZ) < 1e-6);
  for (const side of [-1, 1]) expect(near(z + (side * widthM) / 2).length, `the wall at ${side}`).toBeGreaterThan(1);
});
