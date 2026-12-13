/** Scene-graph checks for the smithy (no WebGL needed). */
import { beforeAll, describe, expect, it } from 'vitest';
import { planCut } from '../src/forge/cut';
import { createBilletRig } from '../src/core/billetRig';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { pointOnBar, solveContact } from '../src/game/contact';
import { ANVIL_HOME } from '../src/game/pose';
import { createSimCore } from '../src/sim/simCore';
import { Box3, Group, Scene, PerspectiveCamera, Light, Mesh, Object3D, Raycaster, Vector3 } from 'three';
import { IMMERSION_FROM, STOCK, WORLD } from '../src/contracts/constants';
import type { FloorBox, SmithyWorld } from '../src/contracts/world';
import { createSmithy, HEARTH, TUB } from '../src/world';
import { ANVIL, ANVIL_X, ROOM, WINDOW } from '../src/world/layout';
import { STEAM } from '../src/world/effects';
import { blurRelief } from '../src/world/textures';
import { createFireLights } from '../src/world/hearth';

const BODY_R = 0.25;
const REACH_TARGET = 1.2;
const REACH_MAX = 2.0;

let world: SmithyWorld;
beforeAll(() => {
  world = createSmithy();
}, 60_000);

const isProxy = (o: Object3D) => o.name.startsWith('proxy:');

function walkable(w: SmithyWorld, x: number, z: number): boolean {
  const b = w.walkBounds;
  if (x < b.minX + BODY_R || x > b.maxX - BODY_R || z < b.minZ + BODY_R || z > b.maxZ - BODY_R) return false;
  return !w.colliders.some((c: FloorBox) => x > c.minX - BODY_R && x < c.maxX + BODY_R && z > c.minZ - BODY_R && z < c.maxZ + BODY_R);
}

/** World-space point along the anchored bar, `s` metres from the tang. */
function barPoint(w: SmithyWorld, id: keyof SmithyWorld['billetAnchors'], s: number): Vector3 {
  const a = w.billetAnchors[id];
  return new Vector3(s, 0, 0).applyQuaternion(a.quaternion).add(a.position);
}

function solids(w: SmithyWorld): Object3D[] {
  const out: Object3D[] = [];
  w.scene.traverse((o) => {
    if ((o as Mesh).isMesh && !isProxy(o) && o.name !== 'sky' && !o.name.startsWith('fx:') && !o.name.startsWith('static:blob')) out.push(o);
  });
  return out;
}

describe('masonry relief', () => {
  it('wraps both axes without smearing one row into the next', () => {
    const impulse = new Float32Array(5 * 4);
    impulse[0] = 1;
    const blurred = blurRelief(impulse, 5, 4, 1);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 5; x++) {
        const nearCorner = (x <= 1 || x === 4) && (y <= 1 || y === 3);
        expect(blurred[y*5+x]).toBeCloseTo(nearCorner ? 1/9 : 0, 6);
      }
    }
    expect(impulse[0]).toBe(1);
  });
});

describe('smithy layout', () => {
  it('lines the window recess with masonry and leaves a clear view down the valley', () => {
    const { minY, maxY, minZ, maxZ } = WINDOW;
    const eye = new Vector3(ROOM.minX + .28, WORLD.eyeHeightM, (minZ+maxZ)/2);
    const targets = solids(world);
    const ray = new Raycaster(eye, new Vector3(-1,-.65,0).normalize());
    expect(ray.intersectObjects(targets, false)).toHaveLength(0);

    ray.far = .5;
    for (const depth of [.08, ROOM.wallT-.1]) {
      const middle = new Vector3(ROOM.minX-depth, (minY+maxY)/2, eye.z);
      for (const side of [-1, 1]) {
        ray.set(middle, new Vector3(0,0,side));
        const hit = ray.intersectObjects(targets, false)[0]!;
        expect(hit.object.name).toBe('static:hearthStone');
        expect(hit.point.z).toBeCloseTo(side < 0 ? minZ : maxZ, 1);
      }
      ray.set(middle, new Vector3(0,-1,0));
      const sill = ray.intersectObjects(targets, false)[0]!;
      expect(sill.object.name).toBe('static:hearthStone');
      expect(sill.point.y).toBeCloseTo(minY, 1);
      ray.set(middle, new Vector3(0,1,0));
      expect(ray.intersectObjects(targets, false)[0]!.object.name).toBe('static:oak');
    }
  });

  it('puts the anvil face exactly at the contract height', () => {
    const ray = new Raycaster();
    const targets = solids(world);
    for (const dx of [ANVIL_X.face0 + 0.02, 0, ANVIL_X.face1 - 0.15]) {
      for (const dz of [-0.03, 0.03]) {
        ray.set(new Vector3(ANVIL.x + dx, 2.4, ANVIL.z + dz), new Vector3(0, -1, 0));
        ray.far = 3;
        const hit = ray.intersectObjects(targets, false).find((h) => h.object.name !== 'static:timber' && h.object.name !== 'static:oak' && h.object.name !== 'static:slate');
        expect(hit, `hit at dx=${dx}`).toBeDefined();
        expect(hit!.point.y).toBeCloseTo(WORLD.anvilFaceHeightM, 3);
      }
    }
  });

  it('lays the bar on the anvil face from IMMERSION_FROM.anvil to the tip, tang toward the horn', () => {
    const a = world.billetAnchors.anvil;
    expect(a.position.y).toBeCloseTo(WORLD.anvilFaceHeightM, 6);
    const from = barPoint(world, 'anvil', IMMERSION_FROM.anvil * STOCK.lengthM);
    const tip = barPoint(world, 'anvil', STOCK.lengthM);
    for (const p of [from, tip]) {
      expect(p.x).toBeGreaterThanOrEqual(ANVIL.x + ANVIL_X.face0);
      expect(p.x).toBeLessThanOrEqual(ANVIL.x + ANVIL_X.face1);
      expect(p.y).toBeCloseTo(WORLD.anvilFaceHeightM, 6);
      expect(Math.abs(p.z - ANVIL.z)).toBeLessThan(0.03);
    }
    // Thickness axis stays vertical.
    expect(new Vector3(0, 1, 0).applyQuaternion(a.quaternion).y).toBeCloseTo(1, 6);
  });

  it('has no joins across the working lip of the hearth', () => {
    const masonry = world.scene.getObjectByName('static:hearthStone') as Mesh;
    const ray = new Raycaster();
    const z = (HEARTH.maxZ + HEARTH.pot.maxZ) / 2;
    for (const x of [HEARTH.pot.minX, HEARTH.fire.x, HEARTH.pot.maxX]) {
      ray.set(new Vector3(x, HEARTH.topY + .1, z), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(masonry)[0]!;
      expect(hit.point.y).toBeCloseTo(HEARTH.topY, 1);
      expect(hit.point.y).toBeGreaterThan(HEARTH.topY - .012);
      expect(hit.face!.normal.y).toBeGreaterThan(.65);
    }
  });

  it('buries the hearth bar in the coal bed from IMMERSION_FROM.hearth onward, even when drawn out', () => {
    const { pot } = HEARTH;
    for (const L of [STOCK.lengthM, STOCK.lengthM * 1.6]) {
      for (let f = IMMERSION_FROM.hearth; f <= 1.0001; f += 0.05) {
        const p = barPoint(world, 'hearth', f * L);
        expect(p.x).toBeGreaterThan(pot.minX);
        expect(p.x).toBeLessThan(pot.maxX);
        expect(p.z).toBeGreaterThan(pot.minZ);
        expect(p.z).toBeLessThan(pot.maxZ + 0.01);
        expect(p.y).toBeGreaterThan(pot.floorY + 0.05);
        expect(p.y).toBeLessThan(HEARTH.topY + 0.08);
      }
    }
  });

  it('plunges the tub bar steeply under water from IMMERSION_FROM.water onward', () => {
    const dir = new Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.tub.quaternion);
    expect(dir.y).toBeLessThan(-0.8);
    for (const L of [STOCK.lengthM, STOCK.lengthM * 1.6]) {
      for (let f = IMMERSION_FROM.water + 0.01; f <= 1.0001; f += 0.05) {
        const p = barPoint(world, 'tub', f * L);
        expect(p.y).toBeLessThan(TUB.waterY);
        expect(p.y).toBeGreaterThan(0.08);
        expect(Math.hypot(p.x - TUB.x, p.z - TUB.z)).toBeLessThan(TUB.radius - 0.04);
      }
    }
    expect(world.billetAnchors.tub.position.y).toBeGreaterThan(TUB.waterY);
  });

  it('spawns the player somewhere walkable', () => {
    expect(walkable(world, world.spawn.x, world.spawn.z)).toBe(true);
  });

  it('lets the player reach every interactable from a walkable spot', () => {
    const ray = new Raycaster();
    const blockers = solids(world);
    for (const { id, object } of world.interactables) {
      const box = new Box3().setFromObject(object);
      let best = Infinity;
      const bestEye = new Vector3();
      const bestTarget = new Vector3();
      for (let x = -3; x <= 3; x += 0.05)
        for (let z = -2.4; z <= 2.4; z += 0.05) {
          if (!walkable(world, x, z)) continue;
          const eye = new Vector3(x, WORLD.eyeHeightM, z);
          const target = box.clampPoint(eye, new Vector3());
          const d = eye.distanceTo(target);
          if (d >= best) continue;
          best = d;
          bestEye.copy(eye);
          bestTarget.copy(target);
        }
      expect(best, `${id} reach`).toBeLessThanOrEqual(REACH_TARGET);
      // Only the closest walkable spot matters. Raycast the full scene once per station.
      const aim = bestTarget.lerp(box.getCenter(new Vector3()), 0.05);
      ray.set(bestEye, aim.sub(bestEye).normalize());
      ray.far = REACH_MAX;
      const hit = ray.intersectObject(object, true)[0];
      expect(hit, `${id} ray`).toBeDefined();
      const blocker = ray.intersectObjects(blockers, false)[0];
      expect(blocker?.distance ?? Infinity, `${id} occlusion`).toBeGreaterThanOrEqual(hit!.distance - 1e-3);
      // The reticle takes the nearest interactable: no other proxy may swallow this one (M5: the plate on the hearth).
      const nearest = world.interactables
        .map((other) => ({ id: other.id, hit: ray.intersectObject(other.object, true)[0] }))
        .filter((h) => h.hit)
        .sort((a, b) => a.hit!.distance - b.hit!.distance)[0];
      expect(nearest?.id, `${id} is the nearest interactable along its ray`).toBe(id);
    }
  });

  it('exposes one proxy per interactable', () => {
    expect(world.interactables.map((i) => i.id).sort()).toEqual(['anvil', 'bellows', 'hearth', 'magnet', 'oil', 'plate', 'rack', 'tub']);
  });

  it('frames the anvil camera above and in front of the work, looking down', () => {
    const { position, target } = world.anvilCamera;
    expect(position.y).toBeGreaterThan(target.y + 0.4);
    expect(position.z).toBeGreaterThan(ANVIL.z);
    expect(target.y).toBeCloseTo(WORLD.anvilFaceHeightM, 1);
  });
});

describe('smithy budgets and API', () => {
  it('casts shadows from at most two lights', () => {
    const casters: Light[] = [];
    world.scene.traverse((o) => {
      if ((o as Light).isLight && o.castShadow) casters.push(o as Light);
    });
    expect(casters.length).toBeLessThanOrEqual(2);
  });

  it('keeps the drawable object count low enough for the 220 draw-call budget', () => {
    let drawables = 0;
    world.scene.traverse((o) => {
      if (((o as Mesh).isMesh || (o as { isPoints?: boolean }).isPoints) && !isProxy(o)) drawables++;
    });
    // Each drawable can be drawn up to three times (camera + two shadow maps).
    expect(drawables * 3).toBeLessThanOrEqual(220);
  });

  it('returns hammer and tongs as groups outside the scene', () => {
    expect(world.hammer.children.length).toBeGreaterThan(0);
    expect(world.tongs.children.length).toBeGreaterThan(0);
    expect(world.hammer.parent).toBeNull();
    expect(world.tongs.parent).toBeNull();
    // Hammer face toward -Z, handle up +Y.
    const box = new Box3().setFromObject(world.hammer);
    expect(box.max.y).toBeGreaterThan(0.25);
    expect(box.min.z).toBeLessThan(-0.05);
  });

  it('updates and bursts sparks without throwing', () => {
    const state = { timeS: 0, fire01: 1, bedK: 1500, airflow01: 0.8, bellows01: 0.5, boil01: 0.7 };
    for (let i = 0; i < 120; i++) {
      state.timeS += 1 / 60;
      world.update(1 / 60, state);
      if (i % 20 === 0) world.burstSparks(new Vector3(-0.5, 0.8, -0.5), 40, 1300);
    }
    world.update(1 / 60, { ...state, fire01: 0, bedK: 293, airflow01: 0, bellows01: 0, boil01: 0 });
  });
});

describe('frame rate and pool sizing', () => {
  // Regression: half the quench steam was dropped, so a hard quench looked like a medium one.
  it('has room for the steam a full boil spawns', () => {
    const meanLifeS = (STEAM.minLifeS + STEAM.maxLifeS) / 2;
    expect(STEAM.perSecond * meanLifeS).toBeLessThanOrEqual(STEAM.capacity);
  });

  // Regression: the hearth light settled five times faster at 144 Hz than at 30 FPS.
  it('lets the hearth light respond at the same speed at any frame rate', () => {
    const powerAfterQuarterSecond = (fps: number) => {
      const lights = createFireLights(new Object3D());
      const frames = fps / 4;
      let power = 0;
      for (let i = 1; i <= frames; i++) power = lights.update(1 / fps, i / fps, 1, 1500, 0.7).power;
      return power;
    };
    expect(powerAfterQuarterSecond(144) / powerAfterQuarterSecond(32)).toBeCloseTo(1, 2);
  });
});

it('inspects the player mesh without changing its geometry or its next placement', () => {
  const scene = new Scene();
  const tongs = new Group();
  const patternTrim = world.patternTrim.clone();
  const store = createWorkpieceStore();
  const rig = createBilletRig({ ...world, scene, tongs, patternTrim }, store);
  const camera = new PerspectiveCamera(70, 16 / 9, .05, 120);
  const snapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(1300);
  snapshot.coreK.fill(1200);
  store.strike(snapshot, { atM: .24, rollRad: 0, energyJ: 75, hammer: 'face' });
  const cut = planCut(store.piece().shape, 'Bevel', .18, 1, .4);
  expect(cut.blocked).toBeUndefined();
  store.remove(cut.shape, cut.source, cut.slots);
  const metal = structuredClone(store.piece().shape);
  const mesh = rig.mesh;
  const exposed = mesh.geometry.getAttribute('aFresh').array.slice();
  expect(exposed.some(Boolean)).toBe(true);
  const vertices = mesh.geometry.getAttribute('position').array.slice();
  rig.place('held', camera, 0);
  expect(tongs.visible).toBe(true);
  expect(patternTrim.visible).toBe(false);
  for (const aspect of [16 / 9, 3 / 4]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    rig.place('held', camera, 0, true, -1.32);
    scene.updateMatrixWorld(true);
    expect(patternTrim.visible).toBe(true);
    expect(tongs.visible).toBe(false);
    for (const end of [0, forge.lengthM(store.piece().shape)]) {
      const p = mesh.localToWorld(new Vector3(end, 0, 0)).project(camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
    }
    const before = mesh.matrixWorld.clone();
    rig.place('held', camera, 0, true, .45);
    scene.updateMatrixWorld(true);
    expect(mesh.matrixWorld.equals(before)).toBe(false);
  }
  expect(mesh.geometry.getAttribute('position').array).toEqual(vertices);
  rig.place('anvil', camera, Math.PI / 2, true);
  scene.updateMatrixWorld(true);
  expect(patternTrim.visible).toBe(true);
  expect(tongs.visible).toBe(false);
  expect(new Box3().setFromObject(patternTrim).min.y).toBeCloseTo(WORLD.anvilFaceHeightM, 4);
  rig.place('anvil', camera, 0, true, null, false);
  scene.updateMatrixWorld(true);
  expect(patternTrim.visible).toBe(false);
  expect(tongs.visible).toBe(false);
  expect(new Box3().setFromObject(mesh).min.y).toBeCloseTo(WORLD.anvilFaceHeightM, 4);
  rig.place('tub', camera, 0, true);
  rig.place('rack', camera, 0, true);
  expect(store.piece().shape).toEqual(metal);
  expect(mesh.geometry.getAttribute('position').array).toEqual(vertices);
  expect(mesh.geometry.getAttribute('aFresh').array).toEqual(exposed);
  expect(mesh.getWorldScale(new Vector3()).x).toBeCloseTo(1);
  expect(patternTrim.visible).toBe(true);
  store.fresh();
  expect(patternTrim.visible).toBe(false);
});

it('a finished piece on its grip: the hammer lands on the bar as drawn, not inside it (M1 review #5)', () => {
  const scene = new Scene();
  const patternTrim = world.patternTrim.clone();
  const store = createWorkpieceStore();
  const rig = createBilletRig({ ...world, scene, tongs: new Group(), patternTrim }, store);
  const camera = new PerspectiveCamera(70, 16 / 9, .05, 120);
  const { shape, grip } = store.piece();
  const origin = new Vector3(...world.anvil.origin);
  for (const [roll, pose] of [[0, ANVIL_HOME], [Math.PI / 4, { ...ANVIL_HOME, z: .02 }]] as const) {
    const contact = solveContact(shape, grip, pose, roll, world.anvil);
    const aimM = .26;
    // Unfinished: drawn exactly at the solver's rest.
    rig.place('anvil', camera, roll, false, null, true, { anvil: { pose, heldY: contact.heldY } });
    expect(rig.anvilLiftM()).toBe(0);
    // Finished with the grip shown: raised onto the grip, and the rig says by how much.
    rig.place('anvil', camera, roll, true, null, true, { anvil: { pose, heldY: contact.heldY } });
    scene.updateMatrixWorld(true);
    expect(rig.anvilLiftM()).toBeGreaterThan(.003);
    expect(new Box3().setFromObject(patternTrim).min.y).toBeCloseTo(origin.y, 4);
    // The drawn top of the bar at the aim, and where the controller puts the hammer.
    const drawn = rig.surfacePoint(aimM, roll, new Vector3()).sub(origin);
    const { lateral } = rig.extent(rig.stationAt(aimM), roll);
    const hammer = pointOnBar(shape, grip, pose, roll, contact.heldY + rig.anvilLiftM(), aimM, lateral, 1)!;
    expect(hammer.y).toBeCloseTo(drawn.y, 4);
    expect(hammer.x).toBeCloseTo(drawn.x, 4);
    expect(hammer.z).toBeCloseTo(drawn.z, 4);
  }
  // Off the anvil, nothing is raised.
  rig.place('rack', camera, 0, true);
  expect(rig.anvilLiftM()).toBe(0);
});

it('moves the reflection with the hot zone and clears it when the bar leaves', () => {
  const camera = new PerspectiveCamera();
  const reflections: number[][] = [];
  const rig = createBilletRig({
    ...world,
    scene: new Scene(),
    tongs: new Group(),
    reflectBar: (...values) => reflections.push(values),
  }, createWorkpieceStore());
  const snapshot = createSimCore().snapshot();
  rig.place('anvil', camera, 0);
  rig.showHeat(snapshot);
  expect(reflections.at(-1)).toEqual([0, 0, 0]);

  snapshot.surfaceK.fill(1350, snapshot.surfaceK.length / 2);
  rig.showHeat(snapshot);
  const half = reflections.at(-1)!;
  expect(half[0]).toBeCloseTo(STOCK.lengthM * .75);
  expect(half[2]).toBeGreaterThan(0);

  snapshot.surfaceK.fill(1350);
  rig.showHeat(snapshot);
  const full = reflections.at(-1)!;
  expect(full[0]).toBeCloseTo(STOCK.lengthM * .5);
  expect(full[1]).toBeCloseTo(half[1] * 2);
  rig.place('held', camera, 0);
  rig.showHeat(snapshot);
  expect(reflections.at(-1)).toEqual([0, 0, 0]);
});
