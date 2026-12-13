/** M1 exit check: the bar drawn in 3D rests where the contact solver (and so the HUD) says it does. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BilletShape } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { poseBarParts } from '../src/core/billetRig';
import { forge } from '../src/forge';
import { solveContact, surfaceAt } from '../src/game/contact';
import { ANVIL_HOME } from '../src/game/pose';
import { ANVIL_GEOMETRY, BAR_POSES } from '../src/world/layout';

const N = BILLET.stations;
const origin = new THREE.Vector3(...ANVIL_GEOMETRY.origin);

/** A forged-looking shape: drawn out, spread at the middle and bent a little off the axis. */
const forged = (() => {
  const s = forge.createStock(STOCK);
  for (let i = 0; i < N; i++) {
    s.ds[i] = s.ds[i]! * 1.2;
    const spread = 1 + .5 * Math.exp(-(((i - 24) / 8) ** 2));
    for (let j = 0; j < BILLET.radial; j++) s.section[(i * BILLET.radial + j) * 2]! *= spread;
    s.offset[2 * i + 1] = .002 * Math.sin(i / 5);
  }
  return s;
})();

/** Every mesh vertex in the anvil frame, with its station and its distance along the bar from the tang. */
function drawn(shape: BilletShape, grip: Grip, pose: BarPose, roll: number) {
  const contact = solveContact(shape, grip, pose, roll, ANVIL_GEOMETRY);
  const parts = { root: new THREE.Group(), roll: new THREE.Group(), bar: new THREE.Group() };
  parts.root.add(parts.roll);
  parts.roll.add(parts.bar);
  // The anvil anchor runs along +x with the bar's thickness up: no rotation (checked below).
  poseBarParts(parts, origin, new THREE.Quaternion(), { pose, heldY: contact.heldY }, roll, grip.end === 'tip', forge.lengthM(shape));
  parts.root.updateMatrixWorld(true);
  const buffers = forge.createMeshBuffers();
  forge.writeMesh(shape, buffers);
  const p = buffers.positions;
  const v = new THREE.Vector3();
  const points: { station: number; along: number; x: number; y: number; z: number }[] = [];
  for (let k = 0; k < buffers.vertexStation.length; k++) {
    v.set(p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!);
    const along = v.x;
    v.applyMatrix4(parts.bar.matrixWorld).sub(origin);
    points.push({ station: buffers.vertexStation[k]!, along, x: v.x, y: v.y, z: v.z });
  }
  return { contact, points };
}

const CASES: { name: string; pose: BarPose; roll: number }[] = [
  { name: 'level', pose: ANVIL_HOME, roll: 0 },
  { name: 'corner down', pose: ANVIL_HOME, roll: Math.PI / 4 },
  { name: 'tilted down to the face', pose: { ...ANVIL_HOME, tiltRad: .2 }, roll: .3 },
  { name: 'tilted up', pose: { ...ANVIL_HOME, x: -.4, tiltRad: -.12 }, roll: 1.1 },
  { name: 'over the near edge', pose: { ...ANVIL_HOME, z: .045 }, roll: 0 },
  { name: 'over the far edge', pose: { ...ANVIL_HOME, z: -.045 }, roll: .2 },
  { name: 'on the step', pose: { ...ANVIL_HOME, x: -.31 }, roll: 0 },
  { name: 'on the horn', pose: { ...ANVIL_HOME, x: -.62, tiltRad: .05 }, roll: .5 },
  { name: 'unsupported', pose: { ...ANVIL_HOME, z: .1 }, roll: 0 },
];
const GRIPS: Grip[] = [{ end: 'tang', fromEndM: 0 }, { end: 'tip', fromEndM: 0 }];

describe('3D bar against the contact solver', () => {
  it('the anvil anchor has no rotation', () => {
    expect(BAR_POSES.anvil.dir).toEqual([1, 0, 0]);
  });

  for (const shape of [forge.createStock(STOCK), forged]) {
    for (const grip of GRIPS) {
      for (const { name, pose, roll } of CASES) {
        it(`${shape === forged ? 'forged' : 'stock'}, ${grip.end} grip, ${name}`, () => {
          const { contact, points } = drawn(shape, grip, pose, roll);
          // Each station's lowest drawn point at its slab middle is where the solver (and the HUD) puts it.
          let s = 0;
          for (let i = 0; i < N; i++) {
            const mid = s + shape.ds[i]! / 2;
            s += shape.ds[i]!;
            const ring = points.filter((q) => q.station === i && Math.abs(q.along - mid) < 1e-6);
            expect(ring.length).toBeGreaterThan(0);
            expect(Math.min(...ring.map((q) => q.y))).toBeCloseTo(contact.bottomY[i]!, 5);
          }
          // Nothing drawn inside the anvil, and where the solver says it touches, the drawing touches.
          let lowestGap = Infinity;
          for (const q of points) {
            const y = surfaceAt(ANVIL_GEOMETRY, q.x, q.z).y;
            if (y > -Infinity) lowestGap = Math.min(lowestGap, q.y - y);
          }
          expect(lowestGap).toBeGreaterThan(-3e-4);
          expect(contact.floating).toBe(name === 'unsupported');
          if (!contact.floating) expect(lowestGap).toBeLessThan(1e-3);
        });
      }
    }
  }
});
