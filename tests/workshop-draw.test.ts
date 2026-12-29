/** What the workshop costs to draw, counted with three's own renderer on a card that only counts (docs/07 §11). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InstancedMesh, Mesh, SpotLight } from 'three';
import { STUFF } from '../src/contracts/stuff';
import { GREEN } from '../src/game/building/timber';
import { buildOf } from '../src/game/building/builds';
import { ROOM } from '../src/world/layout';
import { createStubRenderer, type Drawn } from './helpers/stubRenderer';
import { bring, choose, nights, open, raise, rig, toYard, workshop } from './helpers/workshop';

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
const lookRound = (draw: () => unknown) => {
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
  // With the old smith's tools on the wall and the bog's rock through the door.
  expect(calls).toBeLessThan(165);
  expect(calls - before).toBeLessThanOrEqual(3);
  nights(1);
  look(...ANVIL, 1.4, 2.6);
  expect(draw().sentB).toBeLessThan(40_000);
});

it('every loose stuff has a look of its own on the ground, and none is a plain cone', () => {
  open();
  toYard();
  const cones = () => {
    let count = 0;
    rig.place().scene.traverse((one) => void (count += Number((one as Mesh).geometry?.type === 'ConeGeometry')));
    return count;
  };
  rig.frame();
  let had = cones();
  const plain = Object.keys(STUFF).filter((stuff, i) => {
    bring({ stuff, kg: 10 }, -2 + (i % 5) * 0.9, 9 + Math.floor(i / 5) * 0.9);
    rig.frame();
    const more = cones() > had;
    had = cones();
    return more;
  });
  expect(plain).toEqual([]);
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
  for (const build of ['clearHearth', 'firepot14', 'chimney30', 'roof', 'door', 'workbench', 'grindstone', 'bloomery', 'clamp', 'roastPit']) {
    raise(build, build === 'clamp' ? 'clamp1' : build);
    lookRound(() => expect(draw().compiled, build).toBe(0));
  }
});

it('what is not built yet, and what of the ruin is gone, is not drawn: not even folded to nothing', () => {
  open();
  const draw = drawing();
  /** Of the merged shapes, those with triangles in them that nobody can see. */
  const folded = () => {
    look(8.5, 6, 0, 6);
    return draw().seen.filter((mesh) => mesh.name.startsWith('static:')).flatMap(({ name, geometry }) => {
      const index = geometry.index!, to = Math.min(index.count, geometry.drawRange.count);
      let none = 0;
      for (let i = 0; i < to; i += 3) none += Number(index.getX(i) === index.getX(i + 1));
      return none > 0 || to === 0 ? [`${none} of ${to / 3} in ${name}`] : [];
    });
  };
  expect(folded()).toEqual([]);
  raise('clearHearth');
  raise('roof');
  expect(folded()).toEqual([]);
});

describe('the shadows the fire throws', () => {
  /** Draws for them in this frame. */
  const fire = ({ shadows }: Drawn) => shadows.get((rig.place().scene.getObjectByName('fire:mouth') as SpotLight).shadow.camera) ?? 0;
  /** Every frame drawn on the way there: whether the player was indoors, and what the shadows cost. */
  const walk = (draw: ReturnType<typeof drawing>, x: number, z: number) => {
    const drawn: { indoors: boolean; cost: number; compiled: number }[] = [];
    for (let i = 0; i < 200 && Math.hypot(x - rig.player.x, z - rig.player.z) > 0.12; i++) {
      rig.player.yaw = Math.atan2(-(x - rig.player.x), -(z - rig.player.z));
      rig.hold('KeyW');
      rig.frame();
      const now = draw();
      drawn.push({ indoors: rig.player.z < ROOM.maxZ + ROOM.wallT, cost: fire(now), compiled: now.compiled });
    }
    rig.hold();
    return drawn;
  };

  it('are drawn anew in every frame indoors and in none in the yard, from the door on and back', () => {
    open();
    const draw = drawing();
    lookRound(draw);
    look(1.4, 1.9, 1.4, 6);
    const inside = draw();
    expect(fire(inside)).toBeGreaterThan(20);
    expect(fire(draw())).toBe(fire(inside));
    for (const [x, z] of [[1.4, 6.8], [1.4, 1.9]] as const) {
      const way = walk(draw, x, z);
      expect(new Set(way.map(({ indoors }) => indoors)).size).toBe(2);
      for (const { indoors, cost, compiled } of way) {
        expect(cost > 0).toBe(indoors);
        expect(compiled).toBe(0);
      }
    }
  });

  it('are drawn once for whoever comes into the world in the yard, out of a save or out of the mine', async () => {
    open();
    toYard();
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    expect(rig.player.z).toBeGreaterThan(6);
    let draw = drawing();
    expect(fire(draw())).toBeGreaterThan(20);
    rig.frame();
    expect(fire(draw())).toBe(0);
    rig.host.go('mine', { x: 15, y: 0, z: 5, yaw: 0, pitch: 0 });
    rig.frame(2);
    const inMine = await rig.leaveAndSave();
    rig.host.go('smithy', { x: 8.5, y: 0, z: 6, yaw: Math.PI / 2, pitch: 0 });
    rig.frame(2);
    expect(rig.state().place).toBe('smithy');
    expect(fire(draw())).toBe(0);
    rig.close();
    open({ saved: inMine });
    expect(rig.state().place).toBe('mine');
    draw = drawing();
    rig.host.go('smithy', { x: 8.5, y: 0, z: 6, yaw: Math.PI / 2, pitch: 0 });
    rig.frame(2);
    expect(fire(draw())).toBeGreaterThan(20);
    rig.frame();
    expect(fire(draw())).toBe(0);
  });

  it('are drawn once more when something of the room comes or goes while the player is out', () => {
    open();
    const draw = drawing();
    lookRound(draw);
    for (const need of buildOf('door').steps.flatMap((step) => step.takes)) bring(need, 1.4, 3.6);
    // The leaf is hung from the yard side.
    Object.assign(rig.player, { x: 1.4, z: 4.2 });
    rig.lookAt(2, 1.2, 2.7);
    rig.frame();
    expect(rig.state().aimed).toBe('site:door');
    draw();
    rig.frame();
    expect(fire(draw())).toBe(0);
    rig.press('KeyE');
    draw();
    let hung = 0, frames = 0, drawn = 0;
    for (; frames < 400 && rig.state().work; frames++) {
      const steps = JSON.stringify(workshop().sites);
      rig.left(frames % 10 < 8);
      rig.frame();
      const cost = fire(draw());
      drawn += Number(cost > 0);
      if (JSON.stringify(workshop().sites) === steps) continue;
      hung++;
      expect(cost).toBeGreaterThan(20);
    }
    expect(hung).toBeGreaterThan(3);
    // Once for each, and once when the workshop sees that the door is there.
    expect(drawn).toBeLessThanOrEqual(hung + 1);
    expect(frames).toBeGreaterThan(5 * drawn);
    expect(rig.player.z).toBeGreaterThan(ROOM.maxZ + ROOM.wallT);
  });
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
