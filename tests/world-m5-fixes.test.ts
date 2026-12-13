/** Regressions from the M5 review: the magnet's target, the bar on the plate and in the oil, and fresh stock's colours. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, BufferAttribute, Group, Mesh, Object3D, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { IMMERSION_FROM, OIL_REACH_M, PLATE_CONTACT_M, STOCK, WORLD } from '../src/contracts/constants';
import type { InteractableId, SmithyWorld, WorldVisualState } from '../src/contracts/world';
import { createBilletRig } from '../src/core/billetRig';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { isBlocked } from '../src/game/movement';
import { createSimCore } from '../src/sim/simCore';
import { createSmithy } from '../src/world';
import { HEARTH, OIL_POT, PLATE } from '../src/world/layout';

let world: SmithyWorld;
beforeAll(() => {
  world = createSmithy();
}, 60_000);

const rest: Omit<WorldVisualState, 'timeS'> = { fire01: 0, bedK: 293, airflow01: 0, bellows01: 0, boil01: 0 };

function solids(w: SmithyWorld): Object3D[] {
  const out: Object3D[] = [];
  w.scene.traverse((o) => {
    if ((o as Mesh).isMesh && !o.name.startsWith('proxy:') && o.name !== 'sky' && !o.name.startsWith('fx:') && !o.name.startsWith('static:blob')) out.push(o);
  });
  return out;
}

/** What the reticle rests on, as src/core/targeting.ts picks it: the nearest hit among the interactables. */
function targetOf(w: SmithyWorld, ray: Raycaster): InteractableId | null {
  let best: { id: InteractableId; distance: number } | null = null;
  for (const { id, object } of w.interactables) {
    const hit = ray.intersectObject(object, true)[0];
    if (hit && (!best || hit.distance < best.distance)) best = { id, distance: hit.distance };
  }
  return best?.id ?? null;
}

const proxyCentre = (id: InteractableId) => {
  const entry = world.interactables.find((i) => i.id === id)!;
  entry.object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(entry.object).getCenter(new Vector3());
};

/** Walkable eyes around `centre`, in src/core/debugHook.ts `standAt` order. */
function* standSpots(centre: Vector3): Generator<Vector3> {
  for (const distance of [0.9, 1.1, 0.7, 1.3, 1.5]) {
    for (let step = 0; step < 24; step++) {
      const angle = (step / 24) * Math.PI * 2;
      const x = centre.x + Math.sin(angle) * distance;
      const z = centre.z + Math.cos(angle) * distance;
      if (!isBlocked(x, z, world.colliders, world.walkBounds)) yield new Vector3(x, WORLD.eyeHeightM, z);
    }
  }
}

/** A rig over the shared world, on its own scene, with the piece loaded at `location`. */
function rigWith(shape = newPiece().shape) {
  const store = createWorkpieceStore();
  store.load({ ...newPiece(), shape }, 'rack');
  const rig = createBilletRig({ ...world, scene: new Scene(), tongs: new Group(), patternTrim: world.patternTrim.clone(), reflectBar: () => {} }, store);
  return { rig, store, camera: new PerspectiveCamera() };
}

/** Stock stretched along its length (sections kept: the placement only reads lengths and outlines). */
function stretched(factor: number) {
  const shape = structuredClone(newPiece().shape);
  shape.ds = shape.ds.map((d) => d * factor);
  return shape;
}

/** A flattened blade section: twice as wide, half as thick. */
function flattened() {
  const shape = structuredClone(newPiece().shape);
  for (let k = 0; k < shape.section.length; k += 2) {
    shape.section[k] = shape.section[k]! * 2;
    shape.section[k + 1] = shape.section[k + 1]! * 0.5;
  }
  return shape;
}

describe('magnet target', () => {
  // Regression: the proxy rode the pendulum, so pulling the magnet swung it out from under the reticle, the pull
  // dropped, it swung back, and target, swing and click oscillated.
  it('stays under the reticle while the pull swings the magnet', () => {
    const ray = new Raycaster();
    ray.far = 2;
    let t = 0;
    const settle = () => {
      for (let i = 0; i < 120; i++) world.update(1 / 60, { ...rest, timeS: (t += 1 / 60), magnetPull01: 0 });
      world.scene.updateMatrixWorld(true);
    };
    settle();
    const centre = proxyCentre('magnet');
    let checked = 0;
    for (const eye of standSpots(centre)) {
      settle();
      ray.set(eye, centre.clone().sub(eye).normalize());
      if (targetOf(world, ray) !== 'magnet') continue;
      checked++;
      for (let frame = 0; frame < 60; frame++) {
        const id = targetOf(world, ray);
        expect(id, `from (${eye.x.toFixed(2)}, ${eye.z.toFixed(2)}) at frame ${frame}`).toBe('magnet');
        world.update(1 / 60, { ...rest, timeS: (t += 1 / 60), magnetPull01: id === 'magnet' ? 1 : 0 });
        world.scene.updateMatrixWorld(true);
      }
    }
    expect(checked).toBeGreaterThan(5);
    settle();
  });
});

describe('bar on the temper plate', () => {
  const plateTop = PLATE.baseY + PLATE.thickness;
  /** Lowest world y of the bar over the plate (PLATE_CONTACT_M from the tang). */
  const lowestOverPlate = (mesh: Mesh) => {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    const p = new Vector3();
    let min = Infinity;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (p.x < PLATE_CONTACT_M.fromM || p.x > PLATE_CONTACT_M.toM) continue;
      min = Math.min(min, p.applyMatrix4(mesh.matrixWorld).y);
    }
    return min;
  };

  // Regression: only the anvil lifted the bar by its half height, so the plate held its axis and half the bar sank in.
  for (const [name, shape] of [['stock', undefined], ['a flattened blade', flattened()]] as const) {
    it(`rests ${name} on the plate's top at any roll, without the anvil's reflection`, () => {
      const reflections: number[][] = [];
      const store = createWorkpieceStore();
      if (shape) store.load({ ...newPiece(), shape }, 'rack');
      const rig = createBilletRig({ ...world, scene: new Scene(), tongs: new Group(), patternTrim: world.patternTrim.clone(), reflectBar: (...v) => reflections.push(v) }, store);
      const camera = new PerspectiveCamera();
      const snapshot = createSimCore().snapshot();
      snapshot.surfaceK.fill(1300);
      for (const roll of [0, Math.PI / 2]) {
        rig.place('plate', camera, roll);
        rig.showHeat(snapshot);
        expect(lowestOverPlate(rig.mesh), `roll ${roll}`).toBeCloseTo(plateTop, 3);
      }
      expect(reflections.every((r) => r[2] === 0)).toBe(true);
    });
  }
});

describe('fresh stock', () => {
  // Regression: a new piece reset heat, scale and damage but kept the old bar's temper colours until the next snapshot.
  it('clears the old temper colours', () => {
    const { rig, store } = rigWith();
    const snapshot = createSimCore().snapshot();
    snapshot.oxide01.fill(0.4);
    rig.showHeat(snapshot);
    const oxide = rig.mesh.geometry.getAttribute('aOxide') as BufferAttribute;
    expect(Array.from(oxide.array as Float32Array).some((v) => v > 0)).toBe(true);
    const version = oxide.version;
    store.fresh();
    expect(Array.from(oxide.array as Float32Array).every((v) => v === 0)).toBe(true);
    expect(oxide.version).toBeGreaterThan(version);
  });
});

describe('bar in the oil', () => {
  // Regression: the anchor was fixed, so past ~1.65x stock the tip went through the pot floor (and the smithy floor).
  it('puts the last OIL_REACH_M under the oil, off the pot floor, however long the bar', () => {
    const dir = new Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.oil.quaternion);
    expect(dir.y).toBeLessThan(-0.8);
    for (const factor of [1, 1.65, 2, 2.5]) {
      const L = STOCK.lengthM * factor;
      const { rig, camera } = rigWith(stretched(factor));
      rig.place('oil', camera, 0);
      const at = (s: number) => rig.mesh.localToWorld(new Vector3(s, 0, 0));
      const from01 = Math.max((IMMERSION_FROM.oil * STOCK.lengthM) / L, 1 - OIL_REACH_M / L);
      // The game's immersion starts where the bar meets the oil.
      expect(Math.abs(at(from01 * L).y - OIL_POT.surfaceY), `${factor}x entry`).toBeLessThan(0.01);
      for (let s = from01 * L; s <= L + 1e-9; s += 0.01) {
        const p = at(Math.min(s, L));
        expect(p.y, `${factor}x at ${s.toFixed(2)} m under the oil`).toBeLessThan(OIL_POT.surfaceY);
        expect(p.y, `${factor}x at ${s.toFixed(2)} m off the pot floor`).toBeGreaterThan(OIL_POT.floorY + 0.03);
        expect(Math.hypot(p.x - OIL_POT.x, p.z - OIL_POT.z), `${factor}x at ${s.toFixed(2)} m inside the pot`).toBeLessThan(OIL_POT.radius - 0.04);
      }
      expect(at(0).y, `${factor}x tang`).toBeGreaterThan(OIL_POT.surfaceY);
    }
  });
});

describe('temper plate view', () => {
  // Regression: from where the smith stands to use the plate, the hood's front post hid the bar on it.
  it('shows the bar on the plate from where the smith stands to use it', () => {
    world.scene.updateMatrixWorld(true);
    const centre = proxyCentre('plate');
    const ray = new Raycaster();
    let eye: Vector3 | null = null;
    for (const spot of standSpots(centre)) {
      ray.set(spot, centre.clone().sub(spot).normalize());
      ray.far = 2;
      if (targetOf(world, ray) === 'plate') {
        eye = spot;
        break;
      }
    }
    expect(eye).not.toBeNull();
    const blockers = solids(world);
    const anchor = world.billetAnchors.plate;
    for (let s = PLATE_CONTACT_M.fromM; s <= PLATE_CONTACT_M.toM + 1e-9; s += 0.05) {
      // The top of a seated 24 mm bar.
      const p = new Vector3(s, STOCK.thicknessM, 0).applyQuaternion(anchor.quaternion).add(anchor.position);
      ray.set(eye!, p.clone().sub(eye!).normalize());
      ray.far = eye!.distanceTo(p) - 0.005;
      const hit = ray.intersectObjects(blockers, false)[0];
      expect(hit?.object.name, `bar at ${s.toFixed(2)} m seen from (${eye!.x.toFixed(2)}, ${eye!.z.toFixed(2)})`).toBeUndefined();
    }
  });

  it('keeps the plate on the hearth capstone beside the fire pot, the bar across it as PLATE_CONTACT_M says', () => {
    const { pot } = HEARTH;
    expect(PLATE.baseY).toBe(HEARTH.topY);
    expect(PLATE.minX).toBeGreaterThan(HEARTH.minX);
    expect(PLATE.maxX).toBeLessThan(HEARTH.maxX);
    expect(PLATE.maxX < pot.minX || PLATE.minX > pot.maxX).toBe(true);
    const anchor = world.billetAnchors.plate;
    const near = new Vector3(PLATE_CONTACT_M.fromM, 0, 0).applyQuaternion(anchor.quaternion).add(anchor.position);
    const far = new Vector3(PLATE_CONTACT_M.toM, 0, 0).applyQuaternion(anchor.quaternion).add(anchor.position);
    expect(near.z).toBeCloseTo(PLATE.maxZ, 6);
    expect(far.z).toBeCloseTo(PLATE.minZ, 6);
    expect(near.x).toBeCloseTo((PLATE.minX + PLATE.maxX) / 2, 6);
    // The hearth bar still lies in the hearth's own proxy, and the plate's proxy is not inside it.
    const hearth = new Box3().setFromObject(world.interactables.find((i) => i.id === 'hearth')!.object);
    const plate = new Box3().setFromObject(world.interactables.find((i) => i.id === 'plate')!.object);
    expect(hearth.containsPoint(world.billetAnchors.hearth.position)).toBe(true);
    expect(hearth.intersectsBox(plate)).toBe(false);
  });
});
