/** What the yard looks like, as far as it can be told without a picture: the valley under it, the cliff, the stream and the bog. */
import { Box3, InstancedMesh, Matrix4, Raycaster, ShaderLib, Vector3, type Mesh, type MeshStandardMaterial, type ShaderMaterial } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE } from '../src/contracts/site';
import { createSmithy } from '../src/world';
import { NEAR_WOOD, PANORAMA } from '../src/world/architecture';
import { open, rig } from './helpers/workshop';

vi.setConfig({ testTimeout: 120_000 });
const named = (name: string) => rig.place().scene.getObjectByName(name) as Mesh;

describe('the yard', () => {
  beforeEach(() => open());
  afterEach(() => rig.close());

  it('has a wood under it where the picture of the valley ends, which Free forge does not need', () => {
    expect((named('sky').material as ShaderMaterial).defines).toHaveProperty('YARD');
    expect((createSmithy().scene.getObjectByName('sky') as Mesh<never, ShaderMaterial>).material.defines).not.toHaveProperty('YARD');
    const pictureEnds = -PANORAMA.horizon / PANORAMA.perH;
    expect(NEAR_WOOD, 'its uneven edge too').toBeGreaterThan(pictureEnds + 0.05);
  });

  it('has a cliff that is not laid as a mirror', () => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    (named('yard:hillside').material as MeshStandardMaterial).onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('fract(at)');
    for (const left of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']) expect(shader.fragmentShader).not.toContain(`#include <${left}>`);
  });

  it('has a stream that lies in its bed all the way, down the slope beyond the fence too', () => {
    const water = named('yard:stream'), at = water.geometry.getAttribute('position'), seen = water.geometry.getAttribute('color'), ground = named('yard:ground');
    const down = new Vector3(0, -1, 0), from = new Vector3();
    let west = 0;
    for (let i = 0; i < at.count; i++) {
      from.fromBufferAttribute(at, i).applyMatrix4(water.matrixWorld);
      if (from.x > SITE.hill.minX || seen.getW(i) === 0) continue;
      west = Math.min(west, from.x);
      const hit = new Raycaster(from.clone().setY(from.y + 1), down).intersectObject(ground)[0];
      expect(hit, `ground under ${from.x}, ${from.z}`).toBeDefined();
      expect(from.y - hit!.point.y, `at ${from.x}, ${from.z}`).toBeLessThan(0.2);
    }
    expect(west).toBeLessThan(SITE.yard.minX - 3);
    // Its banks are not straight.
    const nearBank = Array.from({ length: at.count / 9 }, (_, i) => at.getZ(i * 9));
    expect(Math.max(...nearBank) - Math.min(...nearBank)).toBeGreaterThan(0.12);
    expect(Math.min(...nearBank)).toBeGreaterThan(SITE.bog.maxZ);
  });

  it('grows nothing where the bog is dug', () => {
    const grass = named('yard:grass') as InstancedMesh, matrix = new Matrix4(), at = new Vector3(), { bog } = SITE;
    const dug = new Box3(new Vector3(bog.minX, -9, bog.minZ), new Vector3(bog.maxX, 9, bog.maxZ));
    let sedge = 0;
    for (let i = 0; i < grass.count; i++) {
      grass.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      expect(dug.containsPoint(at)).toBe(false);
      sedge += Number(dug.distanceToPoint(at) < 0.5);
    }
    expect(sedge).toBeGreaterThan(60);
  });
});
