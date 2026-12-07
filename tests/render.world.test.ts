/** Scene-graph checks for the smithy (no WebGL needed). */
import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Light, Mesh, Object3D, Raycaster, Vector3 } from 'three';
import { IMMERSION_FROM, STOCK, WORLD } from '../src/contracts/constants';
import type { FloorBox, SmithyWorld } from '../src/contracts/world';
import { createSmithy, HEARTH, TUB } from '../src/world';
import { ANVIL, ANVIL_X } from '../src/world/layout';
import { STEAM } from '../src/world/effects';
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

describe('smithy layout', () => {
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
      let bestHit = Infinity;
      for (let x = -3; x <= 3; x += 0.05)
        for (let z = -2.4; z <= 2.4; z += 0.05) {
          if (!walkable(world, x, z)) continue;
          const eye = new Vector3(x, WORLD.eyeHeightM, z);
          const target = box.clampPoint(eye, new Vector3());
          const d = eye.distanceTo(target);
          if (d >= best) continue;
          best = d;
          // Aim just inside the proxy and check the ray reaches it first.
          const aim = target.clone().lerp(box.getCenter(new Vector3()), 0.05);
          ray.set(eye, aim.clone().sub(eye).normalize());
          ray.far = 5;
          const hitProxy = ray.intersectObject(object, true)[0];
          const hitSolid = ray.intersectObjects(blockers, false)[0];
          if (hitProxy && (!hitSolid || hitSolid.distance >= hitProxy.distance - 1e-3)) bestHit = hitProxy.distance;
          else bestHit = Infinity;
        }
      expect(best, `${id} reach`).toBeLessThanOrEqual(REACH_TARGET);
      expect(bestHit, `${id} ray`).toBeLessThanOrEqual(REACH_MAX);
    }
  });

  it('exposes one proxy per interactable', () => {
    expect(world.interactables.map((i) => i.id).sort()).toEqual(['anvil', 'bellows', 'hearth', 'rack', 'tub']);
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
