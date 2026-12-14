/** Strike v2 phase C: the offcut prop falls, rests, cools, fades and is removed; and it is placed from the bar. */
import { Matrix4, Object3D, Quaternion, Vector3, type BoxGeometry, type Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { createOffcutProps } from '../src/world/offcut';
import {
  atRest, bodyTempK, createBody, fadeStartS, fallTimeS, OFFCUT, opacity, stepBody, tilt01,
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

  it('leaves sideways, and stops skidding once it rests', () => {
    const b = createBody(0, 0.8, 0, 0, 1, 0.024, 1300);
    for (let i = 0; i < 600; i++) stepBody(b, DT);
    expect(b.z).toBeGreaterThan(0.3);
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
