/** Loose rock in one batch: pieces come, change shape and go, for as long as one likes, and each stays where it was put. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createLoose } from '../src/render/rock/loose';
import { heapBuffers, OWN_ROWS, rockGeometry } from '../src/render/rock/shapes';

const heap = (kg: number, seed: number) => rockGeometry(heapBuffers({ rubble: kg }, seed), OWN_ROWS);

it('keeps every piece through a long time of falls and loading', () => {
  const loose = createLoose(new THREE.MeshBasicMaterial(), heap(1, 0), 2, 3000);
  const there = new Map<number, { x: number; corners: number }>();
  for (let i = 1; i <= 160; i++) {
    const geometry = heap(1 + (i * 7) % 30, i);
    // Every third is one that is there already, with less in it now.
    const id = i % 3 === 0 && there.size ? [...there.keys()][i % there.size]! : i;
    loose.set(id, geometry);
    loose.move(id, new THREE.Matrix4().makeTranslation(i, 0, 0));
    there.set(id, { x: i, corners: geometry.getAttribute('position').count });
    if (there.size <= 40) continue;
    const [gone] = there.keys();
    loose.drop(gone!);
    there.delete(gone!);
  }
  const { mesh } = loose;
  expect(mesh.instanceCount, 'and the one that shows nothing').toBe(there.size + 1);
  expect(mesh.geometry.getAttribute('position').count, 'what left makes room').toBeLessThan(90_000);
  const at = new THREE.Matrix4(), found = new Map<number, number>();
  for (let i = 0; i < there.size + 40; i++) {
    let shape: number;
    try {
      shape = mesh.getGeometryIdAt(i);
    } catch {
      continue;
    }
    mesh.getMatrixAt(i, at);
    found.set(at.elements[12]!, mesh.getGeometryRangeAt(shape)!.vertexCount);
  }
  for (const { x, corners } of there.values()) expect(found.get(x), `the piece at ${x}`).toBe(corners);
});
