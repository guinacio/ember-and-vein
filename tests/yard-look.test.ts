/** What the yard looks like, as far as it can be told without a picture: the valley under it, the cliff, the stream and the bog. */
import { Box3, InstancedMesh, Matrix4, Raycaster, RepeatWrapping, ShaderLib, Vector3, type Mesh, type MeshStandardMaterial, type ShaderMaterial } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE } from '../src/contracts/site';
import { createSmithy } from '../src/world';
import { NEAR_WOOD, PANORAMA } from '../src/world/architecture';
import { STONE_TOP_M, stoneView } from '../src/world/smelting/units';
import { DIGS } from '../src/world/yard';
import { open, rig } from './helpers/workshop';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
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
    const cliff = named('yard:hillside').material as MeshStandardMaterial;
    cliff.onBeforeCompile(shader as never, null as never);
    for (const map of [cliff.map!, cliff.normalMap!]) expect([map.wrapS, map.wrapT]).toEqual([RepeatWrapping, RepeatWrapping]);
    for (const left of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']) expect(shader.fragmentShader).not.toContain(`#include <${left}>`);
  });

  it('the cut in the hillside meets the shared lining on both jambs and the lintel', () => {
    const face = named('yard:hillside'), { line: [[x, z]], widthM, heightM, floorY } = SITE.adit;
    const east = new Vector3(1, 0, 0);
    const hit = (across: number, up: number) => new Raycaster(new Vector3(x - 2, floorY + up, z + across), east).intersectObject(face)[0];
    for (const y of [0.05, 1, heightM - 0.01]) for (const s of [-1, 1]) {
      expect(hit(s * (widthM / 2 - 0.01), y)).toBeUndefined();
      expect(hit(s * (widthM / 2 + 0.01), y)?.point.x).toBeCloseTo(x, 1);
    }
    for (const offset of [-0.6, 0, 0.6]) {
      expect(hit(offset, heightM - 0.01)).toBeUndefined();
      expect(hit(offset, heightM + 0.01)?.point.x).toBeCloseTo(x, 1);
    }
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

  it('keeps the bog and the three stream digs free of grass', () => {
    const grass = named('yard:grass') as InstancedMesh, matrix = new Matrix4(), at = new Vector3(), { bog } = SITE;
    const dug = new Box3(new Vector3(bog.minX, -9, bog.minZ), new Vector3(bog.maxX, 9, bog.maxZ));
    let sedge = 0, closest = Infinity;
    for (let i = 0; i < grass.count; i++) {
      grass.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      expect(dug.containsPoint(at)).toBe(false);
      for (const p of Object.values(DIGS)) closest = Math.min(closest, Math.hypot(p.x - at.x, p.z - at.z));
      sedge += Number(dug.distanceToPoint(at) < 0.5);
    }
    expect(sedge).toBeGreaterThan(60);
    expect(closest).toBeGreaterThan(0.6);
  });
});

describe('the stone ore is broken on', () => {
  const { group } = stoneView(), [stone] = group.children as Mesh[];
  const from = new Vector3(), topAt = (x: number, z: number) => new Raycaster(from.set(x, 2, z), new Vector3(0, -1, 0)).intersectObject(stone!)[0]?.point.y ?? 0;
  it('is a boulder and no table: nowhere narrower than its top', () => {
    const at = stone!.geometry.getAttribute('position'), wide = (low: number, high: number) => {
      let most = 0;
      for (let i = 0; i < at.count; i++) if (at.getY(i) >= low && at.getY(i) < high) most = Math.max(most, Math.abs(at.getX(i)));
      return most;
    };
    expect(wide(0, 0.2)).toBeGreaterThan(wide(0.5, 0.6));
  });
  it('is flat wherever ore is laid on it', () => {
    for (let id = 0; id < 40; id++) {
      const out = 0.13 + 0.2 * ((id * 0.618) % 1), x = Math.sin(id * 2.4) * out * 1.3, z = Math.cos(id * 2.4) * out * 0.75;
      expect(topAt(x, z), `${x}, ${z}`).toBeGreaterThan(STONE_TOP_M - 0.03);
      expect(topAt(x, z)).toBeLessThanOrEqual(STONE_TOP_M + 1e-4);
    }
  });
});
