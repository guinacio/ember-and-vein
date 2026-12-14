/** Strike v2 phase C: the offcut prop falls, rests, cools, fades and is removed; and it is placed from the bar. */
import { Matrix4, Object3D, Quaternion, Vector3, type BoxGeometry, type Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { ANVIL, ANVIL_GEOMETRY, BAR_POSES } from '../src/world/layout';
import { createOffcutProps } from '../src/world/offcut';
import {
  atRest, bodyTempK, createBody, fadeStartS, fallTimeS, landingS, OFFCUT, opacity, restHeightAt, stepBody, tilt01,
  type OffcutBody,
} from '../src/world/offcutBody';

const DT = 1 / 60;

describe('the offcut body', () => {
  it('falls from the bar, bounces at most twice, then rests on the floor', () => {
    const b = createBody(0, 0.8, 0, 0, 1, 0.024, 1300);
    let steps = 0;
    const heights: number[] = [];
    while (!atRest(b) && steps++ < 60 * 10) {
      stepBody(b, DT);
      heights.push(b.y);
    }
    expect(atRest(b)).toBe(true);
    expect(b.y).toBe(0.012);
    expect(b.bounces).toBeGreaterThan(0);
    expect(b.bounces).toBeLessThanOrEqual(OFFCUT.maxBounces);
    // It never goes through the floor, and it rises again after the first landing (a bounce).
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(b.restY);
    const first = heights.findIndex((h) => h === b.restY);
    expect(Math.max(...heights.slice(first + 1))).toBeGreaterThan(b.restY + 0.01);
  });

  it('drops nearly straight, nudged along its push, and stops skidding once it rests', () => {
    const b = createBody(0, 0.8, 0, 0, 1, 0.024, 1300);
    for (let i = 0; i < 600; i++) stepBody(b, DT);
    expect(b.z).toBeGreaterThan(0.02);
    expect(b.z).toBeLessThan(0.1);
    expect(b.x).toBe(0);
    expect(b.vz).toBe(0);
    const z = b.z;
    stepBody(b, DT);
    expect(b.z).toBe(z);
  });

  it('first lands when fallTimeS says', () => {
    const b = createBody(0, 0.8, 0, 0, 1, 0.024, 1300);
    let t = 0;
    while (b.landedS < 0) {
      stepBody(b, DT);
      t += DT;
    }
    expect(b.landedS).toBeCloseTo(fallTimeS(0.8 - 0.012), 1);
    expect(t).toBeCloseTo(b.landedS, 6);
  });

  it('tips toward flat as it falls, and stays flat after the first landing', () => {
    const b = createBody(0, 0.8, 0, 0, 1, 0.024, 1300);
    expect(tilt01(b)).toBe(0);
    for (let i = 0; i < 12; i++) stepBody(b, DT);
    expect(tilt01(b)).toBeGreaterThan(0);
    expect(tilt01(b)).toBeLessThan(1);
    for (let i = 0; i < 120; i++) stepBody(b, DT);
    expect(tilt01(b)).toBe(1);
  });

  it('cools exponentially toward ambient and never below it', () => {
    const t0 = bodyTempK(1400, 0);
    const t10 = bodyTempK(1400, 10);
    const t60 = bodyTempK(1400, 60);
    expect(t0).toBe(1400);
    expect(t10).toBeLessThan(t0);
    expect(t60).toBeLessThan(t10);
    expect(t60).toBeGreaterThan(TEMP_K.ambient);
    expect(bodyTempK(1400, OFFCUT.coolTauS) - TEMP_K.ambient).toBeCloseTo((1400 - TEMP_K.ambient) / Math.E, 6);
    expect(bodyTempK(100, 5)).toBe(TEMP_K.ambient);
    const b = createBody(0, 0.5, 0, 0, 1, 0.02, 1400);
    for (let i = 0; i < 60 * 12; i++) stepBody(b, DT);
    expect(b.tempK).toBeCloseTo(bodyTempK(1400, b.ageS), 3);
  });

  it('is removed after its lifetime, sooner once cool, and fades first', () => {
    // A white-hot piece goes at the lifetime or a grace after it is cool, whichever is first.
    expect(fadeStartS(1400)).toBeLessThan(OFFCUT.lifeS);
    expect(fadeStartS(1400)).toBeGreaterThan(OFFCUT.coolGraceS);
    // A piece already dark goes after the grace alone.
    expect(fadeStartS(550)).toBe(OFFCUT.coolGraceS);
    const from = fadeStartS(1400);
    expect(opacity(1400, 0)).toBe(1);
    expect(opacity(1400, from)).toBe(1);
    expect(opacity(1400, from + OFFCUT.fadeS / 2)).toBeCloseTo(0.5, 6);
    expect(opacity(1400, from + OFFCUT.fadeS)).toBe(0);
    expect(opacity(1400, OFFCUT.lifeS + OFFCUT.fadeS)).toBe(0);
  });

  it('never outlives the lifetime, whatever the heat', () => {
    for (const k of [293, 600, 1000, 1300, 1700, 5000]) expect(fadeStartS(k)).toBeLessThanOrEqual(OFFCUT.lifeS);
  });
});

describe('the offcut and the anvil', () => {
  const g = ANVIL_GEOMETRY;
  const [ox, faceY, oz] = g.origin;
  const T = 0.024;
  const HALF = T / 2;

  /** The horn's axis height and radius at anvil-local x, from the samples, or null off it. */
  const horn = (lx: number) => {
    for (let i = 0; i + 1 < g.horn.length; i++) {
      const a = g.horn[i]!;
      const b = g.horn[i + 1]!;
      if (lx <= a.x && lx >= b.x) {
        const t = (a.x - lx) / (a.x - b.x);
        return { axisY: a.axisY + (b.axisY - a.axisY) * t, radius: a.radius + (b.radius - a.radius) * t };
      }
    }
    return null;
  };

  /** Why a centre at (x, y, z) is inside the anvil or the stump (below where it would rest on it), or ''. */
  const inside = (x: number, y: number, z: number): string => {
    const lx = x - ox;
    const lz = z - oz;
    const e = 1e-9;
    if (Math.hypot(x - ANVIL.x, z - ANVIL.z) < ANVIL.stumpRadius - e && y < ANVIL.stumpTopY + HALF - e) return 'stump';
    if (lx > g.face.x0 + e && lx < g.face.x1 - e && Math.abs(lz) < g.face.halfWidth - e && y < faceY + HALF - e) return 'face';
    if (lx > g.step.x0 + e && lx < g.step.x1 - e && Math.abs(lz) < g.step.halfWidth - e && y < faceY + g.step.topY + HALF - e) return 'step';
    const h = horn(lx);
    if (h && Math.abs(lz) < h.radius - e && y < faceY + h.axisY + Math.sqrt(h.radius ** 2 - lz ** 2) + HALF - e) return 'horn';
    return '';
  };

  const settle = (b: OffcutBody) => {
    for (let i = 0; i < 60 * 10 && !atRest(b); i++) stepBody(b, DT);
    expect(atRest(b)).toBe(true);
  };

  it('lands on the face when it leaves the bar over it, lies there, and its fall is the short one to the face', () => {
    const lx = 0.005;
    const b = createBody(ox + lx, faceY + 0.2, oz, 1, 0, T, 1300);
    const fallS = landingS(b);
    expect(fallS).toBeCloseTo(fallTimeS(0.2 - HALF), 6);
    let t = 0;
    while (b.landedS < 0) {
      stepBody(b, DT);
      t += DT;
    }
    expect(b.landedS).toBeCloseTo(fallS, 1);
    settle(b);
    expect(b.y).toBeCloseTo(faceY + HALF, 9);
    expect(b.bounces).toBe(0);
    // Within the face's footprint, a little along the push.
    expect(b.x - ox).toBeGreaterThan(lx);
    expect(b.x - ox).toBeLessThan(g.face.x1);
    expect(Math.abs(b.z - oz)).toBeLessThan(g.face.halfWidth);
    expect(restHeightAt(b.x, b.z)).toBe(faceY);
  });

  it('a piece already at the face when it parts lies there at once', () => {
    const b = createBody(ox, faceY, oz, 1, 0, T, 1300);
    expect(b.y).toBeCloseTo(faceY + HALF, 9);
    expect(atRest(b)).toBe(true);
    expect(landingS(b)).toBe(0);
    for (let i = 0; i < 60; i++) stepBody(b, DT);
    expect(b.x).toBe(ox);
    expect(b.y).toBeCloseTo(faceY + HALF, 9);
  });

  it('lands on the horn top when it leaves the bar over the horn', () => {
    const b = createBody(ox - 0.4, faceY + 0.15, oz, -1, 0, T, 1300);
    settle(b);
    const h = horn(b.x - ox)!;
    expect(h).not.toBeNull();
    expect(b.y).toBeCloseTo(faceY + h.axisY + h.radius + HALF, 9);
    expect(b.bounces).toBe(0);
    expect(b.x - ox).toBeLessThan(-0.4);
    expect(b.x - ox).toBeGreaterThan(-0.45);
  });

  it('beside the anvil it drops to the floor nearly straight down, nudged along the bar toward its free end', () => {
    // A level bar along +x, away from the anvil: a tip piece moves +x, a tang piece -x, and neither moves in z.
    for (const dir of [1, -1]) {
      const b = createBody(1, faceY, -0.5, dir, 0, T, 1300);
      settle(b);
      expect(b.y).toBeCloseTo(HALF, 9);
      expect((b.x - 1) * dir).toBeGreaterThan(0.02);
      expect(Math.abs(b.x - 1)).toBeLessThan(0.1);
      expect(b.z).toBe(-0.5);
    }
    // A bar turned in the floor plane: the travel lies along its axis, no more toward the smith (+z) than that.
    const yaw = 0.7;
    const ax = Math.cos(yaw);
    const az = -Math.sin(yaw);
    const b = createBody(1, faceY, 0.5, ax, az, T, 1300);
    settle(b);
    const dx = b.x - 1;
    const dz = b.z - 0.5;
    expect(Math.hypot(dx, dz)).toBeLessThan(0.1);
    expect(dx * ax + dz * az).toBeGreaterThan(0.02);
    expect(Math.abs(dx * az - dz * ax)).toBeLessThan(1e-9);
  });

  it('never enters the anvil or the stump, whatever the start beside or over it and the push', () => {
    const pushes: [number, number][] = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 2 * Math.PI;
      // The real push (a unit axis) and a far harder one, to press it against every side.
      pushes.push([Math.cos(a), Math.sin(a)], [8 * Math.cos(a), 8 * Math.sin(a)]);
    }
    let landedOnAnvil = 0;
    let blocked = 0;
    for (let x = ANVIL.x - 0.8; x <= ANVIL.x + 0.6; x += 0.04) {
      for (let z = ANVIL.z - 0.45; z <= ANVIL.z + 0.45; z += 0.04) {
        for (const y of [faceY, faceY + 0.012, faceY + 0.1]) {
          for (const [px, pz] of pushes) {
            const b = createBody(x, y, z, px, pz, T, 1300);
            expect(inside(b.x, b.y, b.z)).toBe('');
            let stopped = false;
            for (let i = 0; i < 60 * 4 && !atRest(b); i++) {
              stepBody(b, DT);
              const why = inside(b.x, b.y, b.z);
              if (why) throw new Error(`inside the ${why} at (${b.x}, ${b.y}, ${b.z}) from (${x}, ${y}, ${z}) push (${px}, ${pz})`);
              // Its sideways motion stopped in the air: it met a side.
              if (b.landedS < 0 && b.vx === 0 && b.vz === 0) stopped = true;
            }
            expect(atRest(b)).toBe(true);
            if (b.y > HALF + 1e-6) landedOnAnvil++;
            if (stopped) blocked++;
          }
        }
      }
    }
    // The grid both lands pieces on the anvil and stops others at its sides.
    expect(landedOnAnvil).toBeGreaterThan(0);
    expect(blocked).toBeGreaterThan(0);
  });
});

describe('the offcut prop', () => {
  /** A bar whose mesh sits 0.8 m up, along x, tang at x = 1. */
  const bar = (yaw = 0) =>
    new Matrix4().compose(new Vector3(1, 0.8, -0.5), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(1, 1, 1));
  const facts = { atM: 0.2, end: 'tip' as const, lengthM: 0.08, areaM2: 0.024 * 0.024, tempK: 1300 };

  it('is placed on the bar: a tip piece spans atM to atM + length, a tang piece the length before atM', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar());
    props.drop({ ...facts, end: 'tang', atM: 0.1, lengthM: 0.1 }, bar());
    const [tip, tang] = root.children;
    // Centre along the bar, before any step: tip at 0.2 + 0.04, tang at 0.1 - 0.05.
    expect(tip!.position.x).toBeCloseTo(1 + 0.24, 6);
    expect(tang!.position.x).toBeCloseTo(1 + 0.05, 6);
    expect(tip!.position.y).toBeCloseTo(0.8, 6);
    expect(tip!.position.z).toBeCloseTo(-0.5, 6);
  });

  it('follows the bar when the bar is turned', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar(Math.PI / 2));
    // Yaw π/2 turns +x to -z: the centre is 0.24 m along that from the tang.
    expect(root.children[0]!.position.x).toBeCloseTo(1, 6);
    expect(root.children[0]!.position.z).toBeCloseTo(-0.5 - 0.24, 6);
  });

  it('reports how long it falls, from the bar to the floor', () => {
    const props = createOffcutProps(new Object3D());
    const { fallS } = props.drop(facts, bar());
    expect(fallS).toBeCloseTo(fallTimeS(0.8 - 0.012), 6);
  });

  it('at the anvil, a tip piece parted over the face lands on the face, and says its fall is short', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    const [tx, ty, tz] = BAR_POSES.anvil.tang;
    // The bar on the anvil (along +x), and the same bar held 0.25 m above it.
    for (const lift of [0, 0.25]) {
      const { fallS } = props.drop(facts, new Matrix4().makeTranslation(tx, ty + lift, tz));
      expect(fallS).toBeCloseTo(fallTimeS(Math.max(0, lift - 0.012)), 6);
    }
    for (let i = 0; i < 60 * 3; i++) props.update(DT);
    const g = ANVIL_GEOMETRY;
    for (const piece of root.children) {
      expect(piece.position.y).toBeCloseTo(g.origin[1] + 0.012, 6);
      const lx = piece.position.x - g.origin[0];
      expect(lx).toBeGreaterThan(g.face.x0);
      expect(lx).toBeLessThan(g.face.x1);
      expect(piece.position.z).toBeCloseTo(tz, 9);
    }
  });

  it('a tang piece is nudged toward the tang end, a tip piece toward the tip end', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar());
    props.drop({ ...facts, end: 'tang', atM: 0.1, lengthM: 0.1 }, bar());
    const [tip, tang] = root.children;
    const x0 = [tip!.position.x, tang!.position.x];
    for (let i = 0; i < 60 * 3; i++) props.update(DT);
    expect(tip!.position.x).toBeGreaterThan(x0[0]! + 0.02);
    expect(tang!.position.x).toBeLessThan(x0[1]! - 0.02);
    expect(tip!.position.z).toBeCloseTo(-0.5, 9);
    expect(tang!.position.z).toBeCloseTo(-0.5, 9);
  });

  it('falls to the floor and rests there, glowing while it is hot', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar());
    const piece = root.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    for (let i = 0; i < 60 * 3; i++) props.update(DT);
    expect(piece.position.y).toBeCloseTo(0.012, 6);
    expect(piece.material.emissive.r).toBeGreaterThan(0);
    // Lying flat: its long axis is horizontal.
    const axis = new Vector3(1, 0, 0).applyQuaternion(piece.quaternion);
    expect(Math.abs(axis.y)).toBeLessThan(1e-6);
  });

  it('cools: the glow falls and goes out', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar());
    const piece = root.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    props.update(DT);
    const early = piece.material.emissive.r;
    for (let i = 0; i < 60 * 5; i++) props.update(DT);
    const later = piece.material.emissive.r;
    expect(later).toBeLessThan(early);
    for (let i = 0; i < 60 * 10; i++) props.update(DT);
    expect(piece.material.emissive.r).toBe(0);
  });

  it('is removed after its lifetime and disposes its geometry and material', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar());
    const piece = root.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    let disposed = 0;
    piece.geometry.addEventListener('dispose', () => disposed++);
    piece.material.addEventListener('dispose', () => disposed++);
    for (let i = 0; i < 60 * (OFFCUT.lifeS + OFFCUT.fadeS + 1); i++) props.update(DT);
    expect(props.count).toBe(0);
    expect(root.children).toHaveLength(0);
    expect(disposed).toBe(2);
  });

  it('fades before it goes', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop(facts, bar());
    const piece = root.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    const from = fadeStartS(facts.tempK);
    for (let i = 0; i < 60 * (from + OFFCUT.fadeS / 2); i++) props.update(DT);
    expect(piece.material.transparent).toBe(true);
    expect(piece.material.opacity).toBeGreaterThan(0);
    expect(piece.material.opacity).toBeLessThan(1);
  });

  it('keeps at most maxLive pieces: the oldest goes first, and is disposed', () => {
    const root = new Object3D();
    const props = createOffcutProps(root);
    props.drop({ ...facts, lengthM: 0.01 }, bar());
    const oldest = root.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    let disposed = false;
    oldest.geometry.addEventListener('dispose', () => (disposed = true));
    for (let i = 0; i < OFFCUT.maxLive; i++) props.drop({ ...facts, lengthM: 0.02 + i * 0.01 }, bar());
    expect(props.count).toBe(OFFCUT.maxLive);
    expect(root.children).toHaveLength(OFFCUT.maxLive);
    expect(root.children.includes(oldest)).toBe(false);
    expect(disposed).toBe(true);
  });

  it('is never a target for the reticle', () => {
    const root = new Object3D();
    createOffcutProps(root).drop(facts, bar());
    const hits: unknown[] = [];
    root.children[0]!.raycast({ ray: undefined } as never, hits as never);
    expect(hits).toHaveLength(0);
  });
});
