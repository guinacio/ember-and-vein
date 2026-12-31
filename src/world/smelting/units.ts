/**
 * The smelter's works as they stand and as they look at work (docs/04, docs/19 "Where tracks meet"). Each is drawn in its
 * own frame: the origin on the ground, the side it is worked from toward -Z, as a person with its yaw looks.
 */
import * as THREE from 'three';
import { bevelBox as rounded, taperTube } from '../kit';
import { mulberry32 } from '../rng';
import { drawnFirst, noShape } from '../workshop/warm';
import { CLAMP_H, CLAMP_R, TOP_M, coverRadius, earthCover, shaftLift } from '../kiln';
import { dressed, endsOf, glow, inner, lump, matt, mesh, placed, stoneRing, target, tint, wrapSkin } from './parts';

/** What the views are told; every field is something seen. */
export interface ClampView { shut: boolean; glow01: number; cracks: readonly { angleRad: number; up01: number; open: boolean }[] }
export interface PitView { stuff: string | null; fill01: number; wood01: number; coalK: number }
export interface FurnaceView { wet01: number; cracked01: number; open: boolean; eyeK: number; throatK: number; stack01: number; bellows01: number; hearthK: number }
export interface BoxView { bars: number; packed: boolean; seams: number; lit: boolean; coalK: number }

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
/**
 * Each view is as few meshes as what it shows allows, for a mesh costs a draw and one more for each light it casts a shadow
 * from (docs/07 §11). What comes and goes but does not move or glow by itself is a run of one mesh.
 */
const show = ({ geometry }: THREE.Mesh, from: number, to: number) => geometry.setDrawRange(from, to - from);

export { CLAMP_R, CLAMP_H };
/** Where a crack is on the cover, in the clamp's own frame. Angle 0 is the side it is worked from. */
export function crackAt(angleRad: number, up01: number): THREE.Vector3 {
  const out = CLAMP_R * Math.sqrt(1 - up01 * up01) * 1.01;
  return v(-Math.sin(angleRad) * out, CLAMP_H * up01, -Math.cos(angleRad) * out);
}
/** Prime the instanced splits, exposed coals and inside and outside of the shaft before the first build. */
export function firstFires() {
  const splits = drawnFirst(new THREE.InstancedMesh(noShape(), matt(0), 1));
  const coals = drawnFirst(new THREE.Mesh(noShape(), matt(0)));
  const flue = drawnFirst(new THREE.Mesh(noShape(), matt(0)));
  flue.material.side = THREE.BackSide;
  const clay = drawnFirst(dressed(new THREE.Mesh(noShape(), matt(0)), 'block', 0.5));
  clay.material.side = THREE.DoubleSide;
  return [splits, coals, flue, clay];
}

export function clampView(): UnitView<ClampView> {
  const rng = mulberry32(31), group = new THREE.Group();
  const earth = matt(0x594633);
  const onCover = (a: number, up: number) => {
    const r = coverRadius(a, up);
    return v(-Math.sin(a) * r, up * CLAMP_H, -Math.cos(a) * r);
  };
  const cover: THREE.BufferGeometry[] = [earthCover()];
  // Wisps of the bracken layer show between the last shovelfuls and the short stakes at the foot.
  for (let i = 0; i < 25; i++) {
    const a = i * 2.4, up = 0.04 + 0.88 * rng() ** 2;
    const at = onCover(a, up), tilt = -Math.asin(up);
    cover.push(tint(lump(0.068 + 0.064 * rng(), rng, 0, 0.19).scale(1.4, 0.71, 0.47)
      .rotateX(tilt).rotateY(a).translate(at.x, at.y, at.z), i % 3 ? 0x504333 : 0x46432b, earth));
  }
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, p = onCover(a, 0.08);
    cover.push(tint(new THREE.CylinderGeometry(0.022, 0.034, 0.24 + rng() * 0.12, 5, 1, true)
      .rotateX(0.19).rotateY(a).translate(p.x, 0.13, p.z), 0x755339, earth));
  }
  // Short, split billets edge the dark draught holes. Closing the vents hides the whole run.
  const vents: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * (Math.PI / 3) + 0.25, at = onCover(a, 0.087);
    for (const dx of [-0.09, 0, 0.09]) {
      const block = new THREE.BoxGeometry(dx ? 0.044 : 0.15, dx ? 0.155 : 0.105, dx ? 0.16 : 0.085);
      vents.push(tint(block.rotateZ(dx).translate(dx, 0, -0.016).rotateY(a).translate(at.x, at.y, at.z), dx ? 0x836044 : 0x100e0a, earth));
    }
  }
  const all = [...cover, ...vents], ends = endsOf(all);
  const clamp = dressed(mesh(all, earth, rng, 0.26), 'block', 0.58, 1.12);
  wrapSkin(clamp, ends[0]!, 8, 0.54, true);
  const embers = matt(0x120c08);
  const split = mesh([new THREE.BoxGeometry(0.03, 0.22, 0.03).rotateZ(0.3), new THREE.BoxGeometry(0.025, 0.16, 0.03).rotateZ(-0.6).translate(0.05, -0.1, 0)], embers, rng);
  const splits = new THREE.InstancedMesh(split.geometry, embers, 4);
  splits.count = 0;
  glow(embers, 1050);
  group.add(clamp, splits);
  const place = new THREE.Object3D();
  /** Which cracks are drawn, a bit for each. */
  let drawn = 0;
  const box = target(2 * CLAMP_R * 0.8, CLAMP_H, 2 * CLAMP_R * 0.8);
  group.add(box);
  return {
    group, target: box, halfM: CLAMP_R * 0.86,
    update({ shut, glow01, cracks }) {
      show(clamp, 0, shut ? ends[cover.length - 1]! : ends.at(-1)!);
      glow(earth, 700 + 240 * glow01);
      const open = cracks.reduce((bits, crack, i) => bits | (Number(crack.open) << i), 0);
      if (open === drawn) return;
      drawn = open;
      const now = cracks.filter((crack) => crack.open);
      now.forEach(({ angleRad, up01 }, i) => {
        place.position.copy(crackAt(angleRad, up01));
        place.rotation.y = angleRad;
        place.updateMatrix();
        splits.setMatrixAt(i, place.matrix);
      });
      splits.count = now.length;
      splits.instanceMatrix.needsUpdate = true;
      splits.computeBoundingSphere();
    },
  };
}

export function pitView(): UnitView<PitView> {
  const rng = mulberry32(47), group = new THREE.Group();
  const stone = matt(0x6d675d), LOGS = 10;
  const logs = Array.from({ length: LOGS }, (_, i) =>
    new THREE.CylinderGeometry(0.035, 0.04, 0.85, 7).rotateZ(Math.PI / 2).rotateY(i % 2 ? 0.2 : 1.7).translate(i % 2 ? 0 : ((i >> 1) - 2) * 0.13, 0.09 + 0.07 * (i % 2), i % 2 ? ((i >> 1) - 2) * 0.13 : 0));
  const parts = [...stoneRing(0.62, 15, 0.15, rng), tint(new THREE.CylinderGeometry(0.56, 0.56, 0.03, 20).translate(0, 0.015, 0), 0x17130f, stone), ...tint(logs, 0x6b5236, stone)];
  const ends = endsOf(parts), ring = dressed(mesh(parts, stone, rng, 0.25), 'block', 0.71);
  const coals = matt(0x1c1714);
  const bed = inner(mesh(Array.from({ length: 34 }, (_, i) => {
    const out = 0.46 * Math.sqrt((i + 0.5) / 34);
    return placed(lump(0.05, rng, 0, 0.3), Math.sin(i * 2.4) * out, 0.05, Math.cos(i * 2.4) * out);
  }), coals, rng));
  const load = matt(0xffffff);
  const pieces = inner(mesh(Array.from({ length: 42 }, (_, i) => {
    const out = 0.42 * Math.sqrt((i + 0.5) / 42);
    return placed(lump(0.055, rng, 0, 0.3), Math.sin(i * 2.4) * out, 0.2 + 0.09 * (1 - out / 0.42), Math.cos(i * 2.4) * out);
  }), load, rng, 0.3));
  group.add(ring, bed, pieces);
  const LOADS: Readonly<Record<string, number>> = { bogIron: 0x7a4a26, hematite: 0x6a3230, magnetite: 0x22262c, limestone: 0x8e8778, buildingStone: 0x8e8778, rawBrick: 0x7b6552 };
  const box = target(1.2, 0.4, 1.2);
  group.add(box);
  return {
    group, target: box, halfM: 0.6,
    update({ stuff, fill01, wood01, coalK }) {
      pieces.visible = stuff !== null;
      if (stuff) load.color.setHex(LOADS[stuff] ?? 0x6b6358);
      pieces.scale.setScalar(0.75 + 0.35 * fill01);
      show(ring, 0, ends[parts.length - 1 - LOGS + Math.min(LOGS, Math.ceil(wood01 * LOGS))]!);
      bed.visible = coalK > 400 || wood01 === 0;
      glow(coals, coalK);
      glow(load, coalK - 180);
    },
  };
}

/** The furnace in its own frame: the throat, the tuyere's peep hole, and the mouth of the slag hole. */
export const FURNACE = { throat: [0, 1.36, 0], eye: [0.36, 0.42, 0.06], slag: [0, 0.14, -0.37], run: [0, 0.03, -0.75], topM: TOP_M } as const;
export function furnaceView(): UnitView<FurnaceView> {
  const rng = mulberry32(73), group = new THREE.Group();
  const clay = matt(0x9a7250), inside = matt(0x1a1310), stone = matt(0x6d675d);
  const foot = shaftLift(0, 'breast');
  const wall = [shaftLift(0, 'back'), shaftLift(1), shaftLift(2), shaftLift(3)];
  clay.side = THREE.DoubleSide;
  const shaft = dressed(mesh(wall, clay, rng, 0.16), 'block', 0.5, 0.46);
  wrapSkin(shaft, shaft.geometry.getAttribute('position').count, 4, 0.49);
  group.add(shaft);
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
  const cracks = [[-0.7, 0.55, 0.35], [0.5, 0.75, -0.3], [2.6, 0.5, 0.2]].map(([a, y, lean]) =>
    new THREE.BoxGeometry(0.012, 0.36, 0.02).rotateZ(lean!).rotateY(a!).translate(-Math.sin(a!) * 0.36, y!, -Math.cos(a!) * 0.36));
  const eye = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 });
  const [ex, ey, ez] = FURNACE.eye, [sx, sy, sz] = FURNACE.slag, [rx, ry, rz] = FURNACE.run;
  group.add(inner(mesh([
    new THREE.CircleGeometry(0.028, 14).rotateY(Math.PI).translate(ex + 0.06, ey + 0.012, ez - 0.05),
    new THREE.CircleGeometry(0.034, 12).rotateY(Math.PI).translate(sx, sy, sz - 0.066),
  ], eye, rng, 0)));
  // The tuyere comes in from the right, with its peep hole toward whoever works the furnace.
  const tuyere = taperTube([v(0.3, 0.38, 0.06), v(0.46, 0.42, 0.06), v(0.72, 0.5, 0.06)], [0.045, 0.05, 0.035], 10);
  const channel = placed(lump(0.24, rng, 1, 0.14), rx, ry - 0.03, rz + 0.12, 0, 0.12);
  // A clay collar around the tap, a shallow slag run with banks of burnt stone and chips along its edges.
  const collar = new THREE.TorusGeometry(0.055, 0.018, 5, 13).translate(0, sy, sz - 0.045);
  const run = [tint(channel, 0x342e2c, stone)];
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const r = 0.06 + 0.035 * rng();
    run.push(tint(placed(lump(r, rng, 0, 0.3), side * (0.125 + 0.016 * i), 0.021, -0.44 - 0.083 * i, rng() * 6, 0.68),
      i % 2 ? 0x413734 : 0x5e4c3b, stone));
  }
  // The yard's small bellows: two boards and a leather between them, on a block.
  const board = matt(0x5a4028), leather = matt(0x3a2418), hinge = v(0.72, 0.52, 0.06);
  const under = [bevelBox(0.72, 0.025, 0.42, 0.01).translate(1.08, 0.42, 0.06), bevelBox(0.3, 0.4, 0.3, 0.02).translate(1.12, 0.2, 0.06)];
  // The cracks and the breast come and go, so they are the two ends of all that stands still.
  const still = [
    ...tint(cracks, 0x0a0705, stone), ...stoneRing(0.5, 13, 0.12, rng, (a) => Math.abs(a - Math.PI) < 0.75 || Math.abs(a - Math.PI / 2) < 0.3),
    tint(tuyere, 0xa06a45, stone), ...run, ...tint(under, 0x5a4028, stone), tint(collar, 0x34241e, stone), tint(foot, 0x5d4433, stone),
  ];
  const ends = endsOf(still), standing = dressed(mesh(still, stone, rng, 0.22), 'block', 0.56);
  stone.side = THREE.DoubleSide;
  const upper = inner(mesh([bevelBox(0.72, 0.025, 0.42, 0.01).translate(0.36, 0, 0), new THREE.CylinderGeometry(0.014, 0.014, 0.3, 7).rotateZ(Math.PI / 2).translate(0.84, 0, 0)], board, rng));
  const body = inner(mesh(taperTube([v(0, 0, 0), v(0.3, 0, 0), v(0.68, 0, 0)], [0.03, 0.11, 0.22], 12, 0.8), leather, rng));
  dressed(upper, 'timber', 0.95);
  dressed(body, 'leather', 0.31);
  upper.position.copy(hinge);
  body.position.copy(hinge);
  group.add(standing, upper, body);
  const box = target(0.8, 1.35, 0.8);
  group.add(box);
  const dry = clay.color.clone(), damp = new THREE.Color(0x674a37);
  return {
    group, target: box, halfM: 0.48,
    update({ wet01, cracked01, open, eyeK, throatK, stack01, bellows01, hearthK }) {
      clay.color.lerpColors(dry, damp, wet01);
      show(standing, cracked01 > 0.05 ? 0 : ends[cracks.length - 1]!, ends.at(open ? -3 : -1)!);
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
  const wood = matt(0x5d452d);
  // Burnt hollow where hot iron has lain before.
  const burnt = new THREE.CircleGeometry(0.2, 20).rotateX(-Math.PI / 2).translate(0, STUMP_TOP_M + 0.002, 0);
  const stump = dressed(mesh([trunk.translate(0, STUMP_TOP_M / 2, 0), tint(burnt, 0x1f1712, wood)], wood, rng, 0.3), 'timber', 0.85);
  // Carry the grain up the bark, leaving the cross-cut top alone.
  const uv = stump.geometry.getAttribute('uv');
  for (let i = 0; i < trunk.groups[0]!.count; i++) uv.setXY(i, uv.getY(i) * 0.3, uv.getX(i) / 0.3);
  group.add(stump);
  const box = target(0.5, STUMP_TOP_M + 0.02, 0.5);
  group.add(box);
  return { group, target: box, halfM: 0.26, update() {} };
}

export const STONE_TOP_M = 0.56;
/** The stone ore is broken on: one boulder, wide at its foot and half sunk in the ground, its top struck flat and brown with ore. */
export function stoneView(): UnitView<null> {
  const rng = mulberry32(89), group = new THREE.Group();
  const boulder = lump(1, rng, 3, 0.07), at = boulder.getAttribute('position'), n = new THREE.Vector3();
  const rock = matt(0x6b665b), stains = new Float32Array(at.count * 3), c = new THREE.Color(), bare = new THREE.Color(1, 1, 1);
  const rust = new THREE.Color(0x4f3622), moss = new THREE.Color(0x3a4022);
  for (const one of [rust, moss]) one.setRGB(one.r / rock.color.r, one.g / rock.color.g, one.b / rock.color.b);
  for (let i = 0; i < at.count; i++) {
    n.fromBufferAttribute(at, i);
    const a = Math.atan2(n.z, n.x), up = Math.max(0, n.y), uneven = 0.05 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 7 + n.y * 5) + 0.02 * Math.sin(a * 13 + n.y * 11);
    // Its sides lean in toward the top, which many years of hammering have left a little hollow.
    const out = Math.min(1, Math.hypot(n.x, n.z) * 1.35) * (1.2 - 0.42 * up + uneven * (1.8 - up)), hollow = 0.014 * Math.max(0, 1 - (out / 0.6) ** 2);
    at.setXYZ(i, Math.cos(a) * out * 0.53, Math.min(STONE_TOP_M - hollow, n.y * 0.86), Math.sin(a) * out * 0.41);
    const top = THREE.MathUtils.smoothstep(at.getY(i), STONE_TOP_M - 0.05, STONE_TOP_M - 0.015), patch = 0.5 + 0.3 * Math.sin(n.x * 9 + 2) * Math.sin(n.z * 11) + 0.2 * Math.sin(n.x * 23 + n.z * 19);
    c.copy(bare).multiplyScalar(0.72 + 0.28 * up).lerp(moss, (1 - THREE.MathUtils.smoothstep(at.getY(i), 0.02, 0.26)) * 0.75).lerp(rust, 0.8 * top * Math.min(1, 1.5 * patch * (1.15 - out)));
    c.toArray(stains, i * 3);
  }
  boulder.setAttribute('color', new THREE.BufferAttribute(stains, 3)).computeVertexNormals();
  // Two lesser ones lean on it, and what flew off lies round its foot.
  const others = [[0.52, 0.06, 0.3, 0.2], [-0.42, 0.04, 0.44, 0.15]].map(([x, y, z, r]) => tint(placed(lump(r!, rng, 2, 0.12), x!, y!, z!, r! * 20, 0.8), 0x4e4b42, rock));
  const chips = Array.from({ length: 14 }, (_, i) => {
    const a = i * 2.4 + rng(), far = 1.25 + 0.35 * rng();
    return tint(placed(lump(0.018 + 0.022 * rng(), rng, 0, 0.3), Math.cos(a) * far * 0.55, 0.012, Math.sin(a) * far * 0.43, rng() * 6, 0.7), i % 3 ? 0x5a3d26 : 0x5f5a50, rock);
  });
  group.add(dressed(mesh([boulder, ...others, ...chips], rock, rng, 0.16), 'block', 0.86));
  const box = target(1, 0.2, 0.7, STONE_TOP_M - 0.1);
  group.add(box);
  return { group, target: box, halfM: 0.42, update() {} };
}
/** The steeling box, its lid and what is heaped on it: it fits the shoulder of a hearth, its long side front to back. */
export const BOX_SIZE = { widthM: 0.31, topM: 0.3, deepM: 0.43 } as const;
export function steelBoxView(): UnitView<BoxView> {
  const rng = mulberry32(103), group = new THREE.Group();
  const { widthM: w, topM, deepM: d } = BOX_SIZE, clay = matt(0x73553f);
  const side = (x: number, z: number, wide: number, deep: number) => bevelBox(wide, topM - 0.05, deep, 0.01).translate(x, (topM - 0.05) / 2, z);
  const seam = (x: number, z: number, wide: number, deep: number) => new THREE.BoxGeometry(wide, 0.03, deep).translate(x, topM - 0.058, z);
  const bars = Array.from({ length: 4 }, (_, i) => new THREE.BoxGeometry(0.02, 0.02, 0.3).translate((1.5 - i) * 0.045, 0.235, 0));
  const body = [side(w / 2 - 0.035, 0, 0.045, d - 0.02), side(0.035 - w / 2, 0, 0.045, d - 0.02), side(0, d / 2 - 0.035, w - 0.1, 0.045), side(0, 0.035 - d / 2, w - 0.1, 0.045), new THREE.BoxGeometry(w - 0.1, 0.03, d - 0.1).translate(0, 0.02, 0)];
  const dust = new THREE.BoxGeometry(w - 0.1, 0.1, d - 0.1).translate(0, 0.17, 0), lid = bevelBox(w, 0.05, d, 0.012).translate(0, topM - 0.02, 0);
  const seams = [seam(0, 0.007 - d / 2, w, 0.014), seam(0, d / 2 - 0.007, w, 0.014), seam(0.007 - w / 2, 0, 0.014, d), seam(w / 2 - 0.007, 0, 0.014, d)];
  // Bars before the box and seams after it, so that however many there are is one run.
  const parts = [...tint(bars, 0x4a4744, clay), ...body, tint(dust, 0x1a1816, clay), lid, ...tint(seams, 0x54402f, clay)];
  const ends = endsOf(parts), whole = dressed(mesh(parts, clay, rng), 'block', 0.44, 0.36);
  const LID = bars.length + body.length + 1, coals = matt(0x1a1816);
  const heap = inner(mesh(Array.from({ length: 40 }, (_, i) => {
    const out = Math.sqrt((i + 0.5) / 40), angle = i * 2.4;
    return placed(lump(0.036, rng, 0, 0.3), Math.sin(angle) * out * (w / 2 - 0.05), topM + 0.02 + 0.08 * (1 - out), Math.cos(angle) * out * (d / 2 - 0.05));
  }), coals, rng));
  group.add(whole, heap);
  // On a hearth it stands deep inside what the reticle takes for the hearth itself, which would always be hit first. So a
  // look that meets the box counts as this much nearer (m).
  const box = target(w, topM + 0.14, d), { raycast } = box, AHEAD_M = 0.5;
  box.raycast = (ray, hits) => {
    const mine: THREE.Intersection[] = [];
    raycast.call(box, ray, mine);
    hits.push(...mine.map((hit) => ({ ...hit, distance: Math.max(0, hit.distance - AHEAD_M) })));
  };
  group.add(box);
  return {
    group, target: box, halfM: 0.2,
    update({ bars: count, packed, seams: shut, lit, coalK }) {
      // The lid goes on with the first clay. Until then what is in it can be seen.
      const covered = shut > 0 || lit;
      const last = covered ? LID + shut : packed ? LID - 1 : LID - 2;
      show(whole, count < bars.length ? ends[bars.length - 1 - count]! : 0, ends[last]!);
      heap.visible = lit;
      glow(coals, coalK);
    },
  };
}
