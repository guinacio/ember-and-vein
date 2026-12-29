/**
 * Integration of M1, M5 and M6 in the bar's rig: the tongs' grip and bite (M1) meet the temper plate and the oil pot
 * (M5) and the bench stations' mount (M6). The drawn bar must stay where the heat model and the stations put it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Quaternion, Scene, Vector3, type Mesh } from 'three';
import { STOCK } from '../src/contracts/constants';
import type { SmithyWorld } from '../src/contracts/world';
import type { Grip } from '../src/contracts/workpiece';
import { createBilletRig } from '../src/core/billetRig';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { maxBiteM } from '../src/game/grip';
import { dipLiftM, fullDipM } from '../src/game/hands';
import { placementFor } from '../src/game/session';
import { createSmithy } from '../src/world';
import { OIL_POT, PLATE } from '../src/world/layout';

let world: SmithyWorld;
beforeAll(() => {
  world = createSmithy();
}, 60_000);

/** Stock stretched along its length, its tang end (the first `thickToM` metres) half as thick again. */
function shaped(factor: number, thickToM = 0) {
  const shape = structuredClone(newPiece().shape);
  shape.ds = shape.ds.map((d) => d * factor);
  let at = 0;
  for (let i = 0; i < shape.ds.length; i++) {
    const thick = at + shape.ds[i]! / 2 < thickToM;
    at += shape.ds[i]!;
    if (!thick) continue;
    for (let j = 0; j < 16; j++) {
      const k = (i * 16 + j) * 2;
      shape.section[k] = shape.section[k]! * 1.5;
      shape.section[k + 1] = shape.section[k + 1]! * 1.5;
    }
  }
  return shape;
}

function rigWith(shape: ReturnType<typeof shaped>, grip: Grip) {
  const store = createWorkpieceStore();
  store.load({ ...newPiece(), shape, grip }, 'rack');
  const rig = createBilletRig({ ...world, scene: new Scene(), tongs: new Group(), patternTrim: world.patternTrim.clone(), reflectBar: () => {} }, store);
  return { rig, store, camera: new PerspectiveCamera() };
}

/** World point of the bar `atM` from the tang, on its axis. */
const along = (mesh: Mesh, atM: number) => {
  mesh.updateWorldMatrix(true, false);
  return mesh.localToWorld(new Vector3(atM, 0, 0));
};

describe('the bench stations mount the bar by its tang end, whatever the tongs held (M1 × M6)', () => {
  for (const grip of [{ end: 'tang', fromEndM: 0.05 }, { end: 'tip', fromEndM: 0 }, { end: 'tip', fromEndM: 0.05 }] as Grip[]) {
    it(`${grip.end} grip, bite ${grip.fromEndM * 100} cm`, () => {
      const { rig, camera } = rigWith(shaped(1), grip);
      // Carried in the tongs first: `place` offsets the bite and turns a tip-held bar end for end.
      rig.place('held', camera, 0.4);
      const position = new Vector3(2.7, 0.95, -0.8);
      const quaternion = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7);
      rig.mount(position, quaternion, Math.PI / 2);
      const axis = new Vector3(1, 0, 0).applyQuaternion(quaternion);
      expect(along(rig.mesh, 0).distanceTo(position), 'the tang end sits at the mount').toBeLessThan(1e-9);
      expect(along(rig.mesh, 0.1).distanceTo(position.clone().addScaledVector(axis, 0.1)), 'the bar runs along +x').toBeLessThan(1e-9);
    });
  }
});

describe('the temper plate seats the part the plate touches, from the held end (M1 × M5)', () => {
  const plateTop = PLATE.baseY + PLATE.thickness;
  /** Lowest world y of the bar between `fromM` and `toM` from the tang. */
  const lowestBetween = (mesh: Mesh, fromM: number, toM: number) => {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    const p = new Vector3();
    let min = Infinity;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (p.x < fromM || p.x > toM) continue;
      min = Math.min(min, p.applyMatrix4(mesh.matrixWorld).y);
    }
    return min;
  };

  it('with the tip in the tongs, the tip end rests on the plate even when the tang end is thicker', () => {
    // A 60 cm bar whose first 20 cm (the tang end) is thicker: held by the tip, only the thin part lies on the plate.
    const L = 2 * STOCK.lengthM;
    const { rig, camera } = rigWith(shaped(2, 0.2), { end: 'tip', fromEndM: 0 });
    const placement = placementFor('plate', 0, { end: 'tip', fromEndM: 0 }, L);
    for (const roll of [0, Math.PI / 2]) {
      rig.place('plate', camera, roll);
      expect(lowestBetween(rig.mesh, placement.from01 * L, placement.to01 * L), `roll ${roll}`).toBeCloseTo(plateTop, 3);
    }
  });
});

describe('the oil takes the part the heat model puts under it, bite and grip included (M1 × M5)', () => {
  for (const factor of [1, 2]) {
    const L = STOCK.lengthM * factor;
    for (const grip of [
      { end: 'tang', fromEndM: 0 }, { end: 'tang', fromEndM: maxBiteM(L) }, { end: 'tip', fromEndM: 0.05 },
    ] as Grip[]) {
      it(`${factor}x stock, ${grip.end} grip, bite ${(grip.fromEndM * 100).toFixed(1)} cm`, () => {
        const { rig, camera } = rigWith(shaped(factor), grip);
        // As the roam controller holds it: from the anchor's rest to a full dip.
        rig.place('oil', camera, 0, false, null, false, { quenchLiftM: dipLiftM(fullDipM('oil', L, grip.fromEndM), 'oil', L, grip.fromEndM) });
        const { from01, to01 } = placementFor('oil', 0, grip, L);
        // The boundary of the immersed span (from the free end) is where the bar meets the oil.
        const entry = grip.end === 'tang' ? from01 * L : to01 * L;
        expect(Math.abs(along(rig.mesh, entry).y - OIL_POT.surfaceY), 'entry at the oil').toBeLessThan(0.01);
        const free = grip.end === 'tang' ? L : 0;
        expect(along(rig.mesh, free).y, 'the free end under the oil').toBeLessThan(OIL_POT.surfaceY);
        expect(along(rig.mesh, free).y, 'the free end off the pot floor').toBeGreaterThan(OIL_POT.floorY + 0.03);
      });
    }
  }
});
