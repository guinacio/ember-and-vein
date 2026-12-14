/** Strike v2 phase C: the offcut prop falls, rests, cools, fades and is removed; and it is placed from the bar. */
import { Group, Matrix4, Object3D, Quaternion, Vector3, type BoxGeometry, type Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { poseBarParts } from '../src/core/billetRig';
import { ANVIL, ANVIL_BODY, ANVIL_GEOMETRY, BAR_POSES } from '../src/world/layout';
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

  /**
   * The anvil body's section at `yb` above the stump's top, as the mesh lofts it (`ANVIL_BODY`, `loftRoundedRects`):
   * half-sides and corner radius, or null above or below it.
   */
  const bodySection = (yb: number) => {
    const lv = ANVIL_BODY.levels;
    for (let k = 0; k + 1 < lv.length; k++) {
      const a = lv[k]!;
      const b = lv[k + 1]!;
      if (yb < a.y || yb > b.y) continue;
      const t = (yb - a.y) / (b.y - a.y);
      const w = a.w + (b.w - a.w) * t;
      const d = a.d + (b.d - a.d) * t;
      const r = a.r + (b.r - a.r) * t;
      return { halfX: w / 2, halfZ: d / 2, r };
    }
    return null;
  };

  /**
   * Which solid of the anvil and its stump the point (x, y, z) is inside by more than `e`, as the meshes draw them
   * (`buildAnvil`: the tapered stump, the lofted body, the 65 mm face plate, the 70 mm step, the horn's tube), or ''.
   */
  const solidAt = (x: number, y: number, z: number, e = 5e-4): string => {
    const lx = x - ox;
    const lz = z - oz;
    const az = Math.abs(lz);
    const top = ANVIL.stumpTopY;
    const stumpR = ANVIL.stumpFootRadius + (ANVIL.stumpTopRadius - ANVIL.stumpFootRadius) * (y / top);
    if (y > e && y < top - e && Math.hypot(x - ANVIL.x, z - ANVIL.z) < stumpR - e) return 'stump';
    const sec = bodySection(y - top);
    if (sec) {
      const qx = Math.abs(lx - ANVIL_BODY.centreX) - (sec.halfX - sec.r);
      const qz = az - (sec.halfZ - sec.r);
      const r = sec.r - e;
      if (qx < r && qz < r && (qx <= 0 || qz <= 0 || qx * qx + qz * qz < r * r)) return 'body';
    }
    if (lx > g.face.x0 + e && lx < g.face.x1 - e && az < g.face.halfWidth - e && y > faceY - 0.065 + e && y < faceY - e) return 'face';
    const stepTop = faceY + g.step.topY;
    if (lx > g.step.x0 + e && lx < g.step.x1 - e && az < g.step.halfWidth - e && y > stepTop - 0.07 + e && y < stepTop - e) return 'step';
    const h = horn(lx);
    if (h && Math.hypot(y - (faceY + h.axisY), lz) < h.radius - e) return 'horn';
    return '';
  };

  /** Why a piece centred at (x, y, z), T thick, is inside the anvil or the stump: its underside, or ''. */
  const inside = (x: number, y: number, z: number): string => solidAt(x, y - HALF, z);

  /** The top of the body's solid over anvil-local (lx, lz), scanned down from its highest level; -1 beside it. */
  const bodyTop = (lx: number, lz: number) => {
    const levels = ANVIL_BODY.levels;
    for (let yb = levels[levels.length - 1]!.y; yb >= 0; yb -= 1e-4) {
      if (solidAt(ox + lx, ANVIL.stumpTopY + yb, oz + lz, -1e-6) === 'body') return yb;
    }
    return -1;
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

  it('beside the face, on the body\'s flank, a piece rests on the iron, not inside it (round 4 review)', () => {
    // The bar slid toward the smith to rest on the face's near edge (REACH.z allows 0.1): it parts there, off the face
    // plate's 55 mm but over the body. The flat plinth that stood for the feet laid it 5 cm up, inside the iron.
    const lx = 0.015;
    const lz = 0.06;
    const b = createBody(ox + lx, faceY + HALF, oz + lz, 1, 0, T, 1300);
    settle(b);
    const flank = bodyTop(b.x - ox, b.z - oz);
    expect(flank).toBeGreaterThan(0.1);
    expect(b.y).toBeGreaterThanOrEqual(ANVIL.stumpTopY + flank + HALF - 1e-4);
    expect(b.y).toBeGreaterThan(ANVIL.stumpTopY + 0.062 + 0.03);
    expect(inside(b.x, b.y, b.z)).toBe('');
    // Its rest is the body's top there: the ground reads the loft the mesh is drawn from.
    expect(restHeightAt(b.x, b.z)).toBeCloseTo(ANVIL.stumpTopY + flank, 3);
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
  }, 30_000);

  /**
   * The bar on the anvil as the game poses it (`poseBarParts`), held by `end`, `lengthM` long, its held end at pose x
   * `poseX`; parted at anvil-local x `partLx`. The piece off the free end, its mesh, and 21 points along the drawn box's
   * underside (from its geometry and world matrix) checked against the anvil's and the stump's solids every frame.
   */
  const partOnAnvil = (end: 'tang' | 'tip', lengthM: number, poseX: number, partLx: number) => {
    const root = new Group();
    const roll = new Group();
    const barParts = new Group();
    const meshAnchor = new Object3D();
    root.add(roll);
    roll.add(barParts);
    barParts.add(meshAnchor);
    const tip = end === 'tip';
    poseBarParts({ root, roll, bar: barParts }, new Vector3(ox, faceY, oz), new Quaternion(), { pose: { x: poseX, z: 0, tiltRad: 0 }, heldY: HALF }, 0, tip, lengthM);
    root.updateMatrixWorld(true);
    // From the held end to the part, along the bar.
    const held = partLx - poseX;
    const atM = tip ? lengthM - held : held;
    const scene = new Object3D();
    const props = createOffcutProps(scene);
    const offcut = lengthM - held;
    props.drop({ atM, end: tip ? 'tang' : 'tip', lengthM: offcut, areaM2: T * T, tempK: 1300 }, meshAnchor.matrixWorld);
    const piece = scene.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    const p = new Vector3();
    const buried = () => {
      scene.updateMatrixWorld(true);
      const { width, height } = piece.geometry.parameters;
      for (let k = 0; k <= 20; k++) {
        p.set((k / 20 - 0.5) * width, -height / 2 + 1e-3, 0).applyMatrix4(piece.matrixWorld);
        const why = solidAt(p.x, p.y, p.z);
        if (why) return `${why} at lx ${(p.x - ox).toFixed(3)}, y ${p.y.toFixed(4)}`;
      }
      return '';
    };
    return { piece, offcut, buried, props };
  };

  it('a long end parted over the face, its centre past the heel, lies on the face, held either end (round 4 review)', () => {
    // A 0.415 m Knife-length bar held at the far reach (pose x -0.05), parted at lx 0.10 over the face: the piece's centre
    // lies past the heel (lx 0.232). Reading the centre alone, it fell through the face and lay half in the stump.
    for (const end of ['tang', 'tip'] as const) {
      const run = partOnAnvil(end, 0.415, -0.05, 0.1);
      expect(run.offcut).toBeCloseTo(0.265, 6);
      expect(run.buried(), end).toBe('');
      for (let i = 0; i < 60 * 3; i++) {
        run.props.update(DT);
        expect(run.buried(), `${end} after ${i + 1} frames`).toBe('');
      }
      expect(run.piece.position.y, end).toBeCloseTo(faceY + HALF, 6);
    }
    // Further out, wholly past the heel, it drops beside the anvil to the floor, and lies clear of the stump there.
    for (const end of ['tang', 'tip'] as const) {
      const run = partOnAnvil(end, 0.6, -0.05, 0.3);
      for (let i = 0; i < 60 * 3; i++) {
        run.props.update(DT);
        expect(run.buried(), `${end} after ${i + 1} frames`).toBe('');
      }
      expect(run.piece.position.y, end).toBeLessThan(ANVIL.stumpTopY);
    }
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
