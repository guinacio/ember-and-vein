/** What the workshop costs to draw, counted with three's own renderer on a card that only counts (docs/07 §11). */
import { afterEach, expect, it, vi } from 'vitest';
import type { InstancedMesh, Mesh } from 'three';
import { GREEN } from '../src/game/building/timber';
import { createStubRenderer } from './helpers/stubRenderer';
import { bring, choose, nights, open, rig, toYard } from './helpers/workshop';

vi.setConfig({ testTimeout: 120_000 });
afterEach(() => rig.close());

const look = (x: number, z: number, atX: number, atZ: number) => {
  Object.assign(rig.player, { x, z });
  rig.frame();
  rig.lookAt(atX, 1.2, atZ);
  rig.frame();
};
const ANVIL = [-0.5, 0.1] as const, YARD = [1.4, 6.8] as const;
/** Draws as the engine does after each frame. */
const drawing = () => {
  const card = createStubRenderer();
  return () => card.draw(rig.place().scene, rig.host.cameraRig.camera);
};
/** Everywhere in the room and the yard, so that all there is has been drawn. */
const lookRound = (draw: ReturnType<typeof drawing>) => {
  for (const [x, z] of [ANVIL, YARD]) for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    look(x, z, x + 3 * dx, z + 3 * dz);
    draw();
  }
};
/** Two larches sawn up lie by the trestles. */
const sawnUp = () => bring({ timber: 'plank', count: 36 }, -0.8, 11.5, GREEN);

it('all the planks of two trees add next to nothing to a frame, and their drying sends no shape again', () => {
  open();
  const draw = drawing();
  lookRound(draw);
  look(...ANVIL, 1.4, 2.6);
  const before = draw().calls;
  sawnUp();
  rig.frame();
  const { calls } = draw();
  expect(calls).toBeLessThan(145);
  expect(calls - before).toBeLessThanOrEqual(3);
  nights(1);
  look(...ANVIL, 1.4, 2.6);
  expect(draw().sentB).toBeLessThan(40_000);
});

it('nothing that comes into the world in the middle of play has a shader to wait for', () => {
  open();
  const draw = drawing();
  lookRound(draw);
  for (const plan of ['oreBin', 'oreBin', 'barRack', 'shelf']) {
    Object.assign(rig.player, { x: 0.9, z: 1.6, yaw: 0, pitch: -0.3 });
    choose(plan);
    expect(draw().compiled, plan).toBe(0);
    rig.right(true);
    rig.right(false);
    draw();
  }
  toYard();
  sawnUp();
  rig.lookAt(-0.8, 0, 11.5);
  rig.frame();
  expect(draw().compiled, 'planks').toBe(0);
  const steam = rig.place().scene.getObjectByName('workshop:steam') as InstancedMesh;
  Object.assign(steam, { visible: true, count: 1 });
  expect(draw().compiled, 'steam').toBe(0);
});

it('the wood behind the player is not drawn', () => {
  open();
  const draw = drawing();
  draw();
  look(...ANVIL, -1, -2);
  const names = draw().seen.map((mesh) => mesh.name);
  expect(names).not.toContain('yard:wood');
  expect(names).not.toContain('yard:hill');
  look(...YARD, 0, 0);
  // Stones in the stream and trees that can be felled, among all that is merged by its material.
  const beyond = draw().seen.filter((mesh) => mesh.name.startsWith('static:')).reduce((sum, { geometry }: Mesh) => {
    const at = geometry.getAttribute('position');
    let count = 0;
    for (let i = 0; i < at.count; i++) count += Number(at.getZ(i) > 14.3);
    return sum + count;
  }, 0);
  expect(beyond).toBe(0);
});
