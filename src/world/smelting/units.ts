/**
 * The smelter's works as they stand and as they look at work (docs/04, docs/19 "Where tracks meet"). Each is drawn in its
 * own frame: the origin on the ground, the side it is worked from toward -Z, as a person with its yaw looks.
 */
import * as THREE from 'three';
import { bevelBox as rounded, taperTube } from '../kit';
import { mulberry32 } from '../rng';
import { glow, inner, lump, matt, mesh, placed, stoneRing, target } from './parts';

/** What the views are told; every field is something seen. */
export interface ClampView { shut: boolean; glow01: number; cracks: readonly { angleRad: number; up01: number; open: boolean }[] }
export interface PitView { stuff: string | null; fill01: number; wood01: number; coalK: number }
export interface FurnaceView { wet01: number; cracked01: number; open: boolean; eyeK: number; throatK: number; stack01: number; bellows01: number; hearthK: number }
export interface BoxView { bars: number; packed: boolean; seams: number; coalK: number }

export interface UnitView<S> {
  group: THREE.Group;
  /** What the reticle rests on. */
  target: THREE.Object3D;
  /** Nobody walks nearer to its middle than this (m). */
  halfM: number;
  update(seen: S, dtS: number): void;
}
/** One bevel is enough at this size. */
const bevelBox = (w: number, h: number, d: number, r: number) => rounded(w, h, d, r, 1);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const CLAMP_R = 0.92, CLAMP_H = 0.95;
/** Where a crack is on the cover, in the clamp's own frame. Angle 0 is the side it is worked from. */
export function crackAt(angleRad: number, up01: number): THREE.Vector3 {
  const out = CLAMP_R * Math.sqrt(1 - up01 * up01) * 1.01;
  return v(-Math.sin(angleRad) * out, CLAMP_H * up01, -Math.cos(angleRad) * out);
}
export function clampView(): UnitView<ClampView> {
  const rng = mulberry32(31), group = new THREE.Group();
  const earth = matt(0x4a3d2c), dark = matt(0x0c0a08), fern = matt(0x5a5226);
  const dome = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const position = dome.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const wave = 1 + 0.03 * Math.sin(position.getX(i) * 9) * Math.cos(position.getZ(i) * 11);
    position.setXYZ(i, position.getX(i) * CLAMP_R * wave, position.getY(i) * CLAMP_H, position.getZ(i) * CLAMP_R * wave);
  }
  dome.computeVertexNormals();
  const clods = Array.from({ length: 40 }, (_, i) => {
    const at = crackAt(i * 2.4, 0.05 + 0.85 * ((i * 0.618) % 1));
    return placed(lump(0.045 + 0.04 * rng(), rng, 0, 0.3), at.x * 0.98, at.y, at.z * 0.98, rng() * 6, 0.6);
  });
  group.add(mesh([dome, ...clods], earth, rng, 0.3));
  group.add(inner(mesh(Array.from({ length: 28 }, (_, i) => {
    const at = crackAt(i * 0.2244, 0.03);
    return new THREE.BoxGeometry(0.02, 0.22, 0.012).rotateX(-0.7).rotateY(Math.atan2(at.x, at.z)).translate(at.x, 0.07, at.z);
  }), fern, rng, 0.3)));
  // Billets show at the vents round its foot.
  const vents = inner(mesh(Array.from({ length: 6 }, (_, i) => {
    const at = crackAt(i * (Math.PI / 3) + 0.25, 0.09);
    return new THREE.BoxGeometry(0.15, 0.12, 0.06).rotateY(Math.atan2(at.x, at.z)).translate(at.x * 1.01, at.y, at.z * 1.01);
  }), dark, rng));
  group.add(vents);
  const splits = Array.from({ length: 4 }, () => {
    const material = matt(0x120c08);
    const split = inner(mesh([new THREE.BoxGeometry(0.03, 0.22, 0.03).rotateZ(0.3), new THREE.BoxGeometry(0.025, 0.16, 0.03).rotateZ(-0.6).translate(0.05, -0.1, 0)], material, rng));
    split.visible = false;
    group.add(split);
    return { split, material };
  });
  const box = target(2 * CLAMP_R * 0.8, CLAMP_H, 2 * CLAMP_R * 0.8);
  group.add(box);
  return {
    group, target: box, halfM: CLAMP_R * 0.86,
    update({ shut, glow01, cracks }) {
      vents.visible = !shut;
      glow(earth, 700 + 240 * glow01);
      splits.forEach(({ split, material }, i) => {
        const crack = cracks[i];
        split.visible = crack?.open ?? false;
        if (!crack?.open) return;
        split.position.copy(crackAt(crack.angleRad, crack.up01));
        split.rotation.y = crack.angleRad;
        glow(material, 1050);
      });
    },
  };
}

export function pitView(): UnitView<PitView> {
  const rng = mulberry32(47), group = new THREE.Group();
  group.add(mesh(stoneRing(0.62, 15, 0.15, rng), matt(0x6d675d), rng, 0.25));
  group.add(inner(mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.03, 20).translate(0, 0.015, 0), matt(0x17130f), rng, 0.4)));
  const coals = matt(0x1c1714), wood = matt(0x6b5236);
  const bed = inner(mesh(Array.from({ length: 34 }, (_, i) => {
    const out = 0.46 * Math.sqrt((i + 0.5) / 34);
    return placed(lump(0.05, rng, 0, 0.3), Math.sin(i * 2.4) * out, 0.05, Math.cos(i * 2.4) * out);
  }), coals, rng));
  const logs = Array.from({ length: 10 }, (_, i) => {
    const log = inner(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.85, 7).rotateZ(Math.PI / 2).rotateY(i % 2 ? 0.2 : 1.7).translate(i % 2 ? 0 : ((i >> 1) - 2) * 0.13, 0.09 + 0.07 * (i % 2), i % 2 ? ((i >> 1) - 2) * 0.13 : 0), wood, rng));
    group.add(log);
    return log;
  });
  const load = matt(0xffffff);
  const pieces = inner(mesh(Array.from({ length: 42 }, (_, i) => {
    const out = 0.42 * Math.sqrt((i + 0.5) / 42);
    return placed(lump(0.055, rng, 0, 0.3), Math.sin(i * 2.4) * out, 0.2 + 0.09 * (1 - out / 0.42), Math.cos(i * 2.4) * out);
  }), load, rng, 0.3));
  group.add(bed, pieces);
  const LOADS: Readonly<Record<string, number>> = { bogIron: 0x7a4a26, hematite: 0x6a3230, magnetite: 0x22262c, limestone: 0x8e8778, buildingStone: 0x8e8778, rawBrick: 0x7b6552 };
  const box = target(1.2, 0.4, 1.2);
  group.add(box);
  return {
    group, target: box, halfM: 0.6,
    update({ stuff, fill01, wood01, coalK }) {
      pieces.visible = stuff !== null;
      if (stuff) load.color.setHex(LOADS[stuff] ?? 0x6b6358);
      pieces.scale.setScalar(0.75 + 0.35 * fill01);
      logs.forEach((log, i) => void (log.visible = wood01 * logs.length > i));
      bed.visible = coalK > 400 || wood01 === 0;
      glow(coals, coalK);
      glow(load, coalK - 180);
    },
  };
}

/** The furnace in its own frame: the throat, the tuyere's peep hole, and the mouth of the slag hole. */
export const FURNACE = { throat: [0, 1.36, 0], eye: [0.36, 0.42, 0.06], slag: [0, 0.14, -0.37], run: [0, 0.03, -0.75], topM: 1.34 } as const;
export function furnaceView(): UnitView<FurnaceView> {
  const rng = mulberry32(73), group = new THREE.Group();
  const clay = matt(0x9a7250), inside = matt(0x1a1310), fresh = matt(0x5d4433);
  // A shaft 0.3 m across inside, thick at the foot, open toward the player where the breast wall stands.
  const levels = [[0, 0.42], [0.3, 0.4], [0.75, 0.31], [1.15, 0.26], [1.34, 0.25]] as const;
  const gap = 0.62;
  const wall = new THREE.LatheGeometry(levels.map(([y, r]) => new THREE.Vector2(r, y)), 30);
  const lip = new THREE.RingGeometry(0.15, 0.25, 26).rotateX(-Math.PI / 2).translate(0, FURNACE.topM, 0);
  const foot = new THREE.LatheGeometry([[0, 0.425], [0.31, 0.402]].map(([y, r]) => new THREE.Vector2(r!, y!)), 6, Math.PI - gap / 1, 2 * gap);
  // The breast is cut out of the shaft below 0.3 m, and stands there as a wall of its own.
  const position = wall.getAttribute('position'), index = wall.getIndex()!, kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    let y = 0, x = 0, z = 0;
    for (let k = 0; k < 3; k++) {
      const p = index.getX(i + k);
      y += position.getY(p) / 3;
      x += position.getX(p) / 3;
      z += position.getZ(p) / 3;
    }
    if (!(y < 0.3 && z < 0 && Math.abs(Math.atan2(x, -z)) < gap * 0.8)) kept.push(i);
  }
  wall.setIndex(kept.flatMap((i) => [index.getX(i), index.getX(i + 1), index.getX(i + 2)]));
  clay.side = THREE.DoubleSide;
  group.add(mesh([wall, lip], clay, rng, 0.14));
  const breast = mesh(foot, fresh, rng, 0.2);
  fresh.side = THREE.DoubleSide;
  group.add(breast);
  group.add(mesh(stoneRing(0.5, 13, 0.12, rng, (a) => Math.abs(a - Math.PI) < 0.75 || Math.abs(a - Math.PI / 2) < 0.3), matt(0x6d675d), rng, 0.25));
  const flue = inner(mesh(new THREE.CylinderGeometry(0.155, 0.16, 1.3, 18, 1, true).translate(0, 0.68, 0), inside, rng));
  inside.side = THREE.BackSide;
  group.add(flue);
  const stackSkin = matt(0x1a1816);
  const stack = inner(mesh(Array.from({ length: 24 }, (_, i) => {
    const out = 0.125 * Math.sqrt((i + 0.5) / 24);
    return placed(lump(0.03, rng, 0, 0.3), Math.sin(i * 2.4) * out, 0, Math.cos(i * 2.4) * out);
  }), stackSkin, rng));
  group.add(stack);
  // Cracks, and what is seen of the fire: through the peep hole and at the slag hole.
  const cracks = inner(mesh([[-0.7, 0.55, 0.35], [0.5, 0.75, -0.3], [2.6, 0.5, 0.2]].map(([a, y, lean]) =>
    new THREE.BoxGeometry(0.012, 0.36, 0.02).rotateZ(lean!).rotateY(a!).translate(-Math.sin(a!) * 0.36, y!, -Math.cos(a!) * 0.36)), matt(0x0a0705), rng));
  group.add(cracks);
  const eye = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 });
  const [ex, ey, ez] = FURNACE.eye;
  const peep = new THREE.Mesh(new THREE.CircleGeometry(0.028, 14), eye);
  const [sx, sy, sz] = FURNACE.slag;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.034, 12), eye);
  hole.position.set(sx, sy, sz - 0.052);
  hole.rotation.y = Math.PI;
  // The tuyere comes in from the right, with its peep hole toward whoever works the furnace.
  group.add(mesh(taperTube([v(0.3, 0.38, 0.06), v(0.46, 0.42, 0.06), v(0.72, 0.5, 0.06)], [0.045, 0.05, 0.035], 10), matt(0xa06a45), rng));
  peep.position.set(ex + 0.06, ey + 0.012, ez - 0.05);
  peep.rotation.y = Math.PI;
  group.add(peep, hole);
  const [rx, ry, rz] = FURNACE.run;
  const channel = inner(mesh(placed(lump(0.24, rng, 2, 0.12), rx, ry - 0.03, rz + 0.12, 0, 0.12), matt(0x3a3129), rng));
  group.add(channel);
  // The yard's small bellows: two boards and a leather between them, on a block.
  const board = matt(0x5a4028), leather = matt(0x3a2418);
  const upper = new THREE.Group(), body = mesh(taperTube([v(0, 0, 0), v(0.3, 0, 0), v(0.68, 0, 0)], [0.05, 0.2, 0.22], 12, 0.8), leather, rng);
  const plank = mesh([bevelBox(0.72, 0.025, 0.42, 0.01).translate(0.36, 0, 0), new THREE.CylinderGeometry(0.014, 0.014, 0.3, 7).rotateZ(Math.PI / 2).translate(0.84, 0, 0)], board, rng);
  upper.position.set(0.72, 0.52, 0.06);
  body.position.copy(upper.position);
  upper.add(plank);
  group.add(upper, body, mesh([bevelBox(0.72, 0.025, 0.42, 0.01).translate(1.08, 0.42, 0.06), bevelBox(0.3, 0.4, 0.3, 0.02).translate(1.12, 0.2, 0.06)], board, rng));
  const box = target(0.8, 1.35, 0.8);
  group.add(box);
  const dry = clay.color.clone(), damp = new THREE.Color(0x4e3a2c);
  return {
    group, target: box, halfM: 0.48,
    update({ wet01, cracked01, open, eyeK, throatK, stack01, bellows01, hearthK }) {
      clay.color.lerpColors(dry, damp, wet01);
      breast.visible = !open;
      cracks.visible = cracked01 > 0.05;
      glow(eye, eyeK);
      glow(inside, open ? hearthK - 120 : throatK, 0.6);
      glow(stackSkin, throatK);
      stack.position.y = 0.12 + 1.16 * Math.min(1, stack01);
      stack.visible = stack01 > 0.02;
      const lift = 0.34 * (1 - bellows01);
      upper.rotation.z = 0.06 + lift;
      body.scale.y = 0.45 + 1.3 * lift;
      body.position.y = 0.45 + 0.24 * lift;
    },
  };
}

export const STUMP_TOP_M = 0.52;
export function stumpView(): UnitView<null> {
  const rng = mulberry32(83), group = new THREE.Group();
  const trunk = new THREE.CylinderGeometry(0.27, 0.31, STUMP_TOP_M, 40, 4), bark = trunk.getAttribute('position');
  for (let i = 0; i < bark.count; i++) {
    const [x, z] = [bark.getX(i), bark.getZ(i)], a = Math.atan2(x, z);
    // Furrowed bark, and a flare where the roots began.
    const out = 1 + 0.02 * Math.sin(a * 11) + 0.015 * Math.sin(a * 23 + 1);
    bark.setXYZ(i, x * out, bark.getY(i), z * out);
  }
  trunk.computeVertexNormals();
  group.add(mesh(trunk.translate(0, STUMP_TOP_M / 2, 0), matt(0x5d452d), rng, 0.3));
  // Burnt hollow where hot iron has lain before.
  group.add(inner(mesh(new THREE.CircleGeometry(0.2, 20).rotateX(-Math.PI / 2).translate(0, STUMP_TOP_M + 0.002, 0), matt(0x1f1712), rng, 0.4)));
  const box = target(0.5, STUMP_TOP_M + 0.02, 0.5);
  group.add(box);
  return { group, target: box, halfM: 0.26, update() {} };
}

export const STONE_TOP_M = 0.56;
export function stoneView(): UnitView<null> {
  const rng = mulberry32(89), group = new THREE.Group();
  const slab = lump(0.5, rng, 3, 0.05).scale(1.05, 0.24, 0.75);
  const position = slab.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, Math.min(0.06, position.getY(i)));
  slab.computeVertexNormals();
  group.add(mesh([slab.translate(0, STONE_TOP_M - 0.06, 0), placed(lump(0.2, rng, 1), -0.27, 0.2, 0.02, 0, 1.2), placed(lump(0.21, rng, 1), 0.26, 0.2, 0, 1, 1.15)], matt(0x7a7468), rng, 0.2));
  const box = target(1, 0.2, 0.7, STONE_TOP_M - 0.1);
  group.add(box);
  return { group, target: box, halfM: 0.42, update() {} };
}
/** What stands at either end of the stone for the other work done there. */
export function mouldView(): THREE.Mesh {
  const rng = mulberry32(97);
  const side = (x: number, z: number, w: number, d: number) => new THREE.BoxGeometry(w, 0.07, d).translate(x, 0.035, z);
  return mesh([side(0, 0.065, 0.28, 0.015), side(0, -0.065, 0.28, 0.015), side(0.13, 0, 0.015, 0.13), side(-0.13, 0, 0.015, 0.13)], matt(0x7a5a3a), rng);
}
export function troughView(): THREE.Mesh {
  const rng = mulberry32(101);
  const side = (x: number, z: number, w: number, d: number) => bevelBox(w, 0.2, d, 0.01).translate(x, 0.1, z);
  return mesh([side(0, 0.17, 0.56, 0.03), side(0, -0.17, 0.56, 0.03), side(0.27, 0, 0.03, 0.34), side(-0.27, 0, 0.03, 0.34), new THREE.BoxGeometry(0.54, 0.02, 0.34).translate(0, 0.03, 0)], matt(0x6a4f34), rng);
}

export const BOX_TOP_M = 0.3;
/** The four seams of the lid, each a side of it. */
const SEAMS = [[0, -0.16, 0.5, 0.03], [0, 0.16, 0.5, 0.03], [-0.25, 0, 0.03, 0.32], [0.25, 0, 0.03, 0.32]] as const;
export function steelBoxView(): UnitView<BoxView> {
  const rng = mulberry32(103), group = new THREE.Group();
  const clay = matt(0x8d6347), coal = matt(0x1a1816), wet = matt(0x54402f), iron = matt(0x4a4744, 0.6, 0.5);
  const side = (x: number, z: number, w: number, d: number) => bevelBox(w, BOX_TOP_M - 0.05, d, 0.01).translate(x, (BOX_TOP_M - 0.05) / 2, z);
  group.add(mesh([side(0, 0.15, 0.54, 0.05), side(0, -0.15, 0.54, 0.05), side(0.25, 0, 0.05, 0.3), side(-0.25, 0, 0.05, 0.3), new THREE.BoxGeometry(0.5, 0.03, 0.3).translate(0, 0.02, 0)], clay, rng));
  const lid = mesh(bevelBox(0.56, 0.05, 0.37, 0.012).translate(0, BOX_TOP_M - 0.02, 0), clay, rng);
  const dust = inner(mesh(new THREE.BoxGeometry(0.46, 0.1, 0.26).translate(0, 0.17, 0), coal, rng));
  const bars = Array.from({ length: 4 }, (_, i) => inner(mesh(new THREE.BoxGeometry(0.3, 0.02, 0.02).translate(0, 0.235, (i - 1.5) * 0.05), iron, rng)));
  const seams = SEAMS.map(([x, z, w, d]) => inner(mesh(new THREE.BoxGeometry(w, 0.03, d + 0.02).translate(x, BOX_TOP_M - 0.045, z * 1.16), wet, rng)));
  const heaped = matt(0x1a1816);
  const heap = inner(mesh(Array.from({ length: 40 }, (_, i) => placed(lump(0.05, rng, 0, 0.3), Math.sin(i * 2.4) * (0.32 + 0.1 * rng()), 0.05 + 0.2 * ((i * 0.618) % 1), Math.cos(i * 2.4) * (0.24 + 0.08 * rng()))), heaped, rng));
  group.add(lid, dust, heap, ...bars, ...seams);
  const box = target(0.66, BOX_TOP_M + 0.05, 0.5);
  group.add(box);
  return {
    group, target: box, halfM: 0.3,
    update({ bars: count, packed, seams: shut, coalK }) {
      // The lid goes on with the first clay. Until then what is in it can be seen.
      lid.visible = shut > 0 || coalK > 400;
      dust.visible = packed;
      bars.forEach((bar, i) => void (bar.visible = i < count));
      seams.forEach((seam, i) => void (seam.visible = i < shut));
      heap.visible = packed && lid.visible;
      glow(heaped, coalK);
    },
  };
}
