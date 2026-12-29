/**
 * M6 props: the leg vise and hand tools on the workbench, and the treadle grindstone with its trough.
 *
 * Static parts (rear jaw, frame, trough, axle and hub) go into the shared StaticBatch. What moves lives under
 * the `bench` group: the front jaw assembly (one mesh per material), the wheel, crank, treadle, pitman and
 * water, and the six hand tools as a merged rack (one mesh per material) plus invisible held-tool groups.
 * Holding a tool shows its group and collapses its range in the rack, only when the held tool changes.
 * Only the wheel and the vise's oak jaw and leg cast shadows among the moving parts.
 *
 * Each station has an oil lamp on a wall bracket (`BENCH_LAMPS`): the ironwork is static, the two flames are one
 * unlit mesh, and each carries a small warm point light. The lights are always on and never toggled: three compiles
 * the light count into every lit shader, so a lamp that switched with the station would recompile them all.
 */
import {
  Box3,
  BufferAttribute,
  Color,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BenchProps, BenchTool, FloorBox, Pose } from '../contracts/world';
import { alongSegment, bevelBox, boxUV, StaticBatch, taperTube, trs } from './kit';
import { timber } from './architecture';
import { createTroughWater, TILES, type SmithyMaterials } from './materials';
import { mulberry32 } from './rng';
import { addBlob } from './props';
import { Parts, type PartBatch } from './workshop/parts';

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Bench top height (see buildDressing). */
const BENCH_TOP = 0.84;

// ---------------------------------------------------------------- layout

export const VISE = {
  /** Middle of the jaws: the billet anchor. */
  jaw: { x: 2.42, y: 0.95, z: -0.8 },
  /** Front jaw slides up to this far toward -X when opened. */
  openM: 0.03,
  /** Front assembly pivots on the floor at the leg's foot. */
  pivotX: 2.37,
  camera: { position: [1.95, 1.38, -0.62], target: [2.42, 0.95, -0.66] },
} as const;

const RIM_ANGLE = Math.PI / 4;

export const GRINDSTONE = {
  axle: { x: -2.6, y: 0.78, z: 0.78 },
  radius: 0.3,
  width: 0.06,
  crankRadius: 0.07,
  /** Rim point the piece is pressed to, 45 degrees from the top toward the smith (+X). */
  rim: { x: -2.6 + 0.3 * Math.sin(RIM_ANGLE), y: 0.78 + 0.3 * Math.cos(RIM_ANGLE), z: 0.78 },
  camera: { position: [-1.85, 1.45, 0.55], target: [-2.4, 0.98, 0.8] },
} as const;

/**
 * Oil lamps over the two stations. Without them the only light on a cold bar at the bench is the dusk fill, and a
 * scaled bar sits at the bottom of the tone curve against the dark oak. Each hangs from a wall bracket above and
 * behind the work, out of reach of the tools and outside the focus cameras' frames, about half a metre from the
 * bar. `intensity` is in candela: the hearth's room glow peaks near 1, so these read as a pool on the work and are
 * gone within `rangeM`, well short of the anvil and the hearth. No shadows (the two shadow slots are the sun's and
 * the hearth's).
 */
export const BENCH_LAMPS = {
  color: 0xffb066,
  vise: { wall: [3.0, 1.74, -0.62], flame: [2.56, 1.45, -0.62], intensity: 0.7, rangeM: 2.4 },
  grindstone: { wall: [-3.0, 1.66, 1.27], flame: [-2.42, 1.44, 1.1], intensity: 0.8, rangeM: 2.4 },
} as const;

/** Raycast proxies, generous around the stations and the bar's resting span. */
export const BENCH_PROXIES = {
  vise: { min: [2.25, 0.7, -1.0] as [number, number, number], max: [2.6, 1.15, -0.45] as [number, number, number] },
  grindstone: { min: [-2.95, 0.4, 0.35] as [number, number, number], max: [-2.15, 1.25, 1.2] as [number, number, number] },
};

/** Floor footprints added by this module (the workbench collider itself is widened in index.ts). */
export const GRINDSTONE_COLLIDER: FloorBox = { minX: -3, maxX: -2.25, minZ: 0.35, maxZ: 1.2 };
export const VISE_COLLIDER_MIN_X = 2.34;

// ---------------------------------------------------------------- helpers

type Key = keyof SmithyMaterials;

const IRON = 0x8d8885;
const IRON_DARK = 0x6a6460;
const OAK = 0xcdb9a4;
const TIMBER = 0xb8a690;

/** A batch for moving parts. Only the materials in `casters` cast shadows: small parts do not earn a shadow draw. */
function localBatch(mats: SmithyMaterials, keys: Key[], seed: number, casters: readonly Key[] = []): StaticBatch {
  const batch = new StaticBatch(mulberry32(seed));
  for (const k of keys) batch.define(k, mats[k], TILES[k], { cast: casters.includes(k), receive: true });
  return batch;
}

/** Merges the batch into `parent` as meshes named `bench:<name>:<key>`. */
function buildInto(parent: Group, name: string, batch: StaticBatch): Mesh[] {
  const meshes = batch.build(parent);
  for (const m of meshes) m.name = `bench:${name}:${m.name.replace('static:', '')}`;
  return meshes;
}

/** Round rod between two points. */
function rod(batch: StaticBatch, key: Key, a: Vector3, b: Vector3, r: number, tint: number, radial = 6): void {
  batch.add(key, new CylinderGeometry(r, r, a.distanceTo(b), radial).rotateZ(Math.PI / 2), alongSegment(a, b), { tint, vary: 0 });
}

function ball(batch: StaticBatch, key: Key, at: Vector3, r: number, tint: number, sy = 1): void {
  batch.add(key, new SphereGeometry(r, 8, 6).scale(1, sy, 1), trs(at.x, at.y, at.z), { tint, vary: 0 });
}

function poseFrom(position: Vector3, x: Vector3, y: Vector3): Pose {
  const z = new Vector3().crossVectors(x, y).normalize();
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x.clone().normalize(), y.clone().normalize(), z));
  return { position, quaternion: q };
}

// ---------------------------------------------------------------- vise

function buildViseStatic(batch: StaticBatch): void {
  const { x, z } = VISE.jaw;
  // Rear jaw: an oak block bolted to the bench front, iron-faced toward the clamp point.
  batch.add('oak', bevelBox(0.06, 0.24, 0.12, 0.008), trs(2.47, 0.89, z), { tint: 0xbfac9c });
  batch.add('iron', bevelBox(0.006, 0.12, 0.098, 0.001), trs(x + 0.0185, 0.95, z), { tint: IRON_DARK, vary: 0 });
  // Strap bolting the jaw block down onto the bench top.
  batch.add('iron', bevelBox(0.16, 0.008, 0.05, 0.002), trs(2.57, BENCH_TOP + 0.004, z), { tint: IRON_DARK, vary: 0 });
  for (const bx of [2.54, 2.62]) batch.add('iron', new CylinderGeometry(0.008, 0.008, 0.006, 6), trs(bx, BENCH_TOP + 0.011, z), { tint: IRON, vary: 0 });
  addBlob(batch, VISE.pivotX, z, 0.22, 0.22);
}

/** Front jaw, leg, screw and tommy bar: a group pivoting on the floor so the jaw top swings out toward -X. */
function buildViseFront(mats: SmithyMaterials): Group {
  const { jaw, pivotX } = VISE;
  const front = new Group();
  front.name = 'bench:vise:front';
  front.position.set(pivotX, 0, jaw.z);
  // The oak jaw and leg cast; the iron screw, face and tommy bar are too small to.
  const b = localBatch(mats, ['oak', 'iron'], 7101, ['oak']);
  const L = (px: number, py: number, pz: number) => v3(px - pivotX, py, pz - jaw.z);
  // Jaw and leg are one oak piece in the batch: two overlapping boxes.
  b.add('oak', bevelBox(0.06, 0.13, 0.1, 0.008), trs(0, 0.945, 0), { tint: OAK });
  b.add('oak', bevelBox(0.05, 0.9, 0.07, 0.008), trs(0, 0.43, 0), { tint: 0xbfac9c });
  // Iron face and screw.
  b.add('iron', bevelBox(0.006, 0.12, 0.098, 0.001), trs(0.033, 0.95, 0), { tint: IRON_DARK, vary: 0 });
  rod(b, 'iron', L(2.3, 0.905, jaw.z), L(2.47, 0.905, jaw.z), 0.011, IRON_DARK, 8);
  b.add('iron', new CylinderGeometry(0.022, 0.022, 0.016, 10).rotateZ(Math.PI / 2), trs(2.33 - pivotX, 0.905, 0), { tint: IRON_DARK, vary: 0 });
  // Tommy bar through the screw head, with knobs.
  rod(b, 'iron', L(2.31, 0.905, jaw.z - 0.08), L(2.31, 0.905, jaw.z + 0.08), 0.0055, IRON, 6);
  for (const s of [-1, 1]) ball(b, 'iron', L(2.31, 0.905, jaw.z + s * 0.085), 0.0115, IRON);
  buildInto(front, 'vise', b);
  return front;
}

// ---------------------------------------------------------------- hand tools

const TOOLS: readonly BenchTool[] = ['saw', 'file', 'drill', 'coarseStone', 'fineStone', 'strop'];

/** Each tool in its own frame: origin = middle of the cutting part, +X = stroke, +Y away from the work. */
function buildTool(tool: BenchTool, mats: SmithyMaterials): Group {
  const g = new Group();
  g.name = `bench:tool:${tool}`;
  const keys: Key[] =
    tool === 'saw' || tool === 'file' || tool === 'drill' ? ['iron', 'timber'] : tool === 'strop' ? ['leather'] : ['hearthStone'];
  const b = localBatch(mats, keys, 7200 + TOOLS.indexOf(tool));
  switch (tool) {
    case 'saw': {
      // Blade along X with the teeth edge at y = 0; tubular bow above; pistol grip at -X.
      b.add('iron', bevelBox(0.3, 0.015, 0.0012, 0), trs(0.01, 0.0075, 0), { tint: 0x9b9794, vary: 0 });
      const top = 0.088;
      const pts = [v3(0.17, 0.004, 0), v3(0.17, top, 0), v3(-0.15, top, 0), v3(-0.15, 0.004, 0)];
      for (let i = 0; i < pts.length - 1; i++) rod(b, 'iron', pts[i]!, pts[i + 1]!, 0.0042, IRON_DARK);
      b.add('iron', bevelBox(0.012, 0.014, 0.014, 0.002), trs(0.178, 0.006, 0), { tint: IRON, vary: 0 });
      b.add('timber', bevelBox(0.04, 0.105, 0.03, 0.009), trs(-0.195, 0.052, 0, 0, 0, 0.12), { tint: TIMBER });
      break;
    }
    case 'file': {
      b.add('iron', bevelBox(0.2, 0.006, 0.022, 0.0015), trs(0, 0.003, 0), { tint: 0x77726f, vary: 0 });
      rod(b, 'iron', v3(-0.1, 0.003, 0), v3(-0.14, 0.0135, 0), 0.0035, IRON_DARK);
      b.add('iron', new CylinderGeometry(0.0125, 0.0125, 0.014, 10).rotateZ(Math.PI / 2), trs(-0.145, 0.0135, 0), { tint: IRON_DARK, vary: 0 });
      const pts = [-0.152, -0.172, -0.2, -0.23, -0.252].map((x) => v3(x, 0.0135, 0));
      b.add('timber', taperTube(pts, [0.0085, 0.0125, 0.0135, 0.0115, 0.008], 8), undefined, { tint: TIMBER });
      break;
    }
    case 'drill': {
      // Brace: bit tip at the origin, spindle along +Y, crank offset toward +X, round head on top.
      rod(b, 'iron', v3(0, 0, 0), v3(0, 0.095, 0), 0.0035, 0x9b9794);
      b.add('iron', new CylinderGeometry(0.011, 0.011, 0.034, 10), trs(0, 0.112, 0), { tint: IRON_DARK, vary: 0 });
      const path = [v3(0, 0.125, 0), v3(0, 0.17, 0), v3(0.085, 0.17, 0), v3(0.085, 0.27, 0), v3(0, 0.27, 0), v3(0, 0.3, 0)];
      for (let i = 0; i < path.length - 1; i++) rod(b, 'iron', path[i]!, path[i + 1]!, 0.0055, IRON);
      for (const p of path.slice(1, 5)) ball(b, 'iron', p, 0.0055, IRON);
      b.add('timber', taperTube([v3(0.085, 0.185, 0), v3(0.085, 0.205, 0), v3(0.085, 0.235, 0), v3(0.085, 0.255, 0)], [0.011, 0.0145, 0.0145, 0.011], 8), undefined, { tint: TIMBER });
      b.add('timber', new SphereGeometry(0.03, 10, 7).scale(1, 0.75, 1), trs(0, 0.322, 0), { tint: TIMBER });
      break;
    }
    case 'coarseStone':
      b.add('hearthStone', bevelBox(0.15, 0.025, 0.05, 0.004), trs(0, 0.0125, 0), { tint: 0x9d907c, vary: 0 });
      break;
    case 'fineStone':
      b.add('hearthStone', bevelBox(0.15, 0.025, 0.05, 0.004), trs(0, 0.0125, 0), { tint: 0xd6cfc0, vary: 0 });
      break;
    case 'strop':
      // Leather face on the work side (y = 0..3 mm), dark wood paddle and handle above and behind it.
      b.add('leather', bevelBox(0.17, 0.003, 0.046, 0.001), trs(0.04, 0.0015, 0), { tint: 0xa87a52, vary: 0 });
      b.add('leather', bevelBox(0.25, 0.012, 0.05, 0.004), trs(-0.005, 0.009, 0), { tint: 0x5b4a3c, vary: 0 });
      b.add('leather', bevelBox(0.09, 0.012, 0.03, 0.005), trs(-0.17, 0.009, 0), { tint: 0x5b4a3c, vary: 0 });
      break;
  }
  buildInto(g, `tool:${tool}`, b);
  return g;
}

/** Bench layout: where each tool's bounding box centres on the bench top, and how it lies. */
const REST_LAYOUT: Record<BenchTool, { x: number; z: number; yaw: number; roll: number }> = {
  saw: { x: 2.58, z: -0.4, yaw: -Math.PI / 2, roll: Math.PI / 2 },
  file: { x: 2.575, z: 0.0, yaw: -Math.PI / 2, roll: 0 },
  strop: { x: 2.58, z: 0.36, yaw: -Math.PI / 2, roll: 0 },
  coarseStone: { x: 2.72, z: 0.03, yaw: -Math.PI / 2, roll: 0 },
  fineStone: { x: 2.84, z: 0.03, yaw: -Math.PI / 2, roll: 0 },
  drill: { x: 2.8, z: 0.3, yaw: 0, roll: Math.PI / 2 },
};

function restPose(group: Group, spec: { x: number; z: number; yaw: number; roll: number }): Pose {
  const q = new Quaternion().setFromAxisAngle(v3(0, 1, 0), spec.yaw).multiply(new Quaternion().setFromAxisAngle(v3(1, 0, 0), spec.roll));
  group.position.set(0, 0, 0);
  group.quaternion.copy(q);
  group.updateMatrixWorld(true);
  const box = new Box3().setFromObject(group);
  const c = box.getCenter(new Vector3());
  return { position: v3(spec.x - c.x, BENCH_TOP + 0.0005 - box.min.y, spec.z - c.z), quaternion: q };
}

/**
 * The six tools at rest, merged into one mesh per material under a `bench:rack` group. Each tool keeps its
 * vertex range in every mesh (`userData.ranges[tool] = [firstVertex, vertexCount]`), so holding a tool can
 * collapse that range to a point instead of costing a second draw. Called only when the held tool changes.
 */
interface Rack {
  group: Group;
  setHidden(tool: BenchTool, hidden: boolean): void;
}

function buildRack(tools: ReadonlyMap<BenchTool, Group>, rest: ReadonlyMap<BenchTool, Pose>): Rack {
  const byMaterial = new Map<Mesh['material'], { key: string; geos: BufferGeometry[]; ranges: Record<string, [number, number]>; verts: number }>();
  for (const tool of TOOLS) {
    const pose = rest.get(tool)!;
    const m = new Matrix4().compose(pose.position, pose.quaternion, v3(1, 1, 1));
    for (const child of tools.get(tool)!.children) {
      const mesh = child as Mesh;
      let slot = byMaterial.get(mesh.material);
      if (!slot) byMaterial.set(mesh.material, (slot = { key: mesh.name.split(':').pop()!, geos: [], ranges: {}, verts: 0 }));
      const geo = mesh.geometry.clone().applyMatrix4(m);
      const count = geo.getAttribute('position').count;
      slot.ranges[tool] = [slot.verts, count];
      slot.verts += count;
      slot.geos.push(geo);
    }
  }
  const group = new Group();
  group.name = 'bench:rack';
  const meshes: { mesh: Mesh; rest: Float32Array }[] = [];
  for (const [material, slot] of byMaterial) {
    const merged = mergeGeometries(slot.geos);
    if (!merged) throw new Error(`bench rack: merge failed for ${slot.key}`);
    for (const g of slot.geos) g.dispose();
    // Bounds from the rest layout, once: they must not shrink when a range is collapsed.
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const mesh = new Mesh(merged, material);
    mesh.name = `bench:rack:${slot.key}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.ranges = slot.ranges;
    group.add(mesh);
    meshes.push({ mesh, rest: Float32Array.from(merged.getAttribute('position').array as Float32Array) });
  }
  return {
    group,
    setHidden(tool, hidden) {
      for (const { mesh, rest: restPositions } of meshes) {
        const range = (mesh.userData.ranges as Record<string, [number, number]>)[tool];
        if (!range) continue;
        const attr = mesh.geometry.getAttribute('position') as BufferAttribute;
        const array = attr.array as Float32Array;
        const from = range[0] * 3;
        const to = (range[0] + range[1]) * 3;
        if (hidden) array.fill(0, from, to);
        else array.set(restPositions.subarray(from, to), from);
        attr.needsUpdate = true;
      }
    },
  };
}

// ---------------------------------------------------------------- grindstone

const AXLE = v3(GRINDSTONE.axle.x, GRINDSTONE.axle.y, GRINDSTONE.axle.z);
const FRAME_Z = [0.52, 1.04] as const;
const TROUGH = { x: -2.6, z: 0.78, outerX: 0.4, outerZ: 0.32, bottomY: 0.36, topY: 0.52, wall: 0.025 };
/** Water surface heights: just above the dry floor, and the full level 2 cm up the rim. */
const WATER_Y = { empty: TROUGH.bottomY + 0.025, full: GRINDSTONE.axle.y - GRINDSTONE.radius + 0.02 };
const TREADLE = { hingeX: -2.8, hingeY: 0.08, hingeZ: 0.77, length: 0.54, upRad: 0.2, attach: v3(0.25, 0.03, 0.35) };

function buildGrindstoneStatic(batch: StaticBatch): void {
  const ax = GRINDSTONE.axle;
  for (const z of FRAME_Z) {
    timber(batch, 'oak', v3(-2.87, 0, z), v3(-2.62, 0.82, z), 0.055, 0.06, { tint: 0xbfac9c });
    timber(batch, 'oak', v3(-2.33, 0, z), v3(-2.58, 0.82, z), 0.055, 0.06, { tint: 0xbfac9c });
    batch.add('oak', bevelBox(0.12, 0.09, 0.07, 0.012), trs(ax.x, ax.y, z), { tint: 0x7a6858 });
    batch.add('iron', bevelBox(0.13, 0.014, 0.076, 0.003), trs(ax.x, ax.y + 0.052, z), { tint: IRON_DARK, vary: 0 });
  }
  timber(batch, 'oak', v3(-2.81, 0.2, FRAME_Z[0]), v3(-2.39, 0.2, FRAME_Z[0]), 0.045, 0.05, { tint: 0x9a8876 });
  // Stretchers carrying the trough.
  for (const x of [-2.77, -2.43]) timber(batch, 'oak', v3(x, 0.33, 0.5), v3(x, 0.33, 1.06), 0.05, 0.04, { tint: 0x9a8876 });
  // Treadle hinge posts and pin.
  for (const z of [0.635, 0.905]) batch.add('oak', bevelBox(0.05, 0.12, 0.03, 0.006), trs(TREADLE.hingeX, 0.06, z), { tint: 0x7a6858 });
  rod(batch, 'iron', v3(TREADLE.hingeX, TREADLE.hingeY, 0.62), v3(TREADLE.hingeX, TREADLE.hingeY, 0.92), 0.006, IRON_DARK);
  // Trough: floor, long walls, end walls and iron straps.
  const { x, z, outerX, outerZ, bottomY, topY, wall } = TROUGH;
  const h = topY - bottomY;
  batch.add('timber', bevelBox(outerX, wall, outerZ, 0.004), trs(x, bottomY + wall / 2, z), { tint: 0x8a7a68 });
  for (const s of [-1, 1]) {
    batch.add('timber', bevelBox(outerX, h, wall, 0.004), trs(x, bottomY + h / 2, z + s * (outerZ / 2 - wall / 2)), { tint: 0x8a7a68 });
    batch.add('timber', bevelBox(wall, h, outerZ, 0.004), trs(x + s * (outerX / 2 - wall / 2), bottomY + h / 2, z), { tint: 0x8a7a68 });
    for (const sx of [-0.12, 0.12]) batch.add('iron', bevelBox(0.014, 0.14, 0.006, 0.0015), trs(x + sx, bottomY + h / 2, z + s * (outerZ / 2 + 0.002)), { tint: IRON_DARK, vary: 0 });
  }
  addBlob(batch, ax.x, ax.z, 0.95, 1.1);
  // Axle and hub are symmetric about the axle, so turning the wheel never moves them: static.
  rod(batch, 'iron', v3(ax.x, ax.y, 0.48), v3(ax.x, ax.y, 1.14), 0.014, IRON_DARK, 8);
  batch.add('iron', new CylinderGeometry(0.045, 0.045, 0.08, 12).rotateX(Math.PI / 2), trs(ax.x, ax.y, ax.z), { tint: IRON_DARK, vary: 0 });
}

interface Grindstone {
  group: Group;
  set(state: { angleRad: number; pedal01: number; water01: number }): void;
}

function buildGrindstone(mats: SmithyMaterials): Grindstone {
  const group = new Group();
  group.name = 'bench:grindstone';
  const ax = GRINDSTONE.axle;

  // Wheel + crank turn together about the axle (world Z).
  const wheelPivot = new Group();
  wheelPivot.name = 'bench:grindstone:wheelPivot';
  wheelPivot.position.copy(AXLE);
  const wheelGeo = new CylinderGeometry(GRINDSTONE.radius, GRINDSTONE.radius, GRINDSTONE.width, 56, 1).rotateX(Math.PI / 2);
  boxUV(wheelGeo, TILES.hearthStone[0], TILES.hearthStone[1]);
  const pos = wheelGeo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const tint = new Color(0xb9a688);
  for (let i = 0; i < pos.count; i++) {
    // Uneven wear and staining that reads as rotation.
    const a = Math.atan2(pos.getY(i), pos.getX(i));
    const k = 0.86 + 0.09 * Math.sin(3 * a + 1.1) + 0.06 * Math.sin(7 * a + 0.4) + 0.04 * Math.sin(13 * a);
    col.set([tint.r * k, tint.g * k, tint.b * k], i * 3);
  }
  wheelGeo.setAttribute('color', new BufferAttribute(col, 3));
  const wheel = new Mesh(wheelGeo as BufferGeometry, mats.hearthStone);
  wheel.name = 'bench:grindstone:wheel';
  wheel.castShadow = true;
  wheel.receiveShadow = true;
  wheelPivot.add(wheel);

  const crank = localBatch(mats, ['iron'], 7301);
  const zr = (wz: number) => wz - ax.z;
  crank.add('iron', bevelBox(0.095, 0.018, 0.012, 0.003), trs(0.0275, 0, zr(1.1)), { tint: IRON, vary: 0 });
  rod(crank, 'iron', v3(GRINDSTONE.crankRadius, 0, zr(1.1)), v3(GRINDSTONE.crankRadius, 0, zr(1.14)), 0.007, IRON, 8);
  buildInto(wheelPivot, 'grindstone', crank);
  group.add(wheelPivot);

  // Treadle board and its arm out past the frame, hinged near the floor; front toward +X.
  const treadle = new Group();
  treadle.name = 'bench:grindstone:treadle';
  treadle.position.set(TREADLE.hingeX, TREADLE.hingeY, TREADLE.hingeZ);
  const tb = localBatch(mats, ['oak'], 7302);
  tb.add('oak', bevelBox(TREADLE.length, 0.03, 0.24, 0.006), trs(TREADLE.length / 2, 0, 0), { tint: 0xa08c78 });
  tb.add('oak', bevelBox(0.04, 0.025, 0.25, 0.005), trs(TREADLE.attach.x, 0.0, 0.245), { tint: 0x8a7a68 });
  tb.add('oak', bevelBox(0.04, 0.05, 0.03, 0.005), trs(TREADLE.attach.x, 0.012, TREADLE.attach.z), { tint: 0x7a6858 });
  buildInto(treadle, 'grindstone:treadle', tb);
  group.add(treadle);

  // Pitman: a unit rod scaled to the distance between crank pin and treadle arm.
  const pitman = new Group();
  pitman.name = 'bench:grindstone:pitman';
  const pb = localBatch(mats, ['iron'], 7303);
  pb.add('iron', new CylinderGeometry(0.0065, 0.0065, 1, 6).translate(0, 0.5, 0), undefined, { tint: IRON, vary: 0 });
  buildInto(pitman, 'grindstone:pitman', pb);
  group.add(pitman);

  // Water in the trough: its own still, rough water, not the quench tub's (docs/18 G4).
  const water = new Mesh(
    new PlaneGeometry(TROUGH.outerX - 2 * TROUGH.wall, TROUGH.outerZ - 2 * TROUGH.wall).rotateX(-Math.PI / 2), createTroughWater(mats.water));
  water.name = 'bench:grindstone:water';
  water.position.set(TROUGH.x, WATER_Y.empty, TROUGH.z);
  water.receiveShadow = true;
  group.add(water);

  const pin = new Vector3();
  const foot = new Vector3();
  const dir = new Vector3();
  const up = new Vector3(0, 1, 0);
  const pinZ = TREADLE.hingeZ + TREADLE.attach.z;
  const set: Grindstone['set'] = ({ angleRad, pedal01, water01 }) => {
    wheelPivot.rotation.z = angleRad;
    const theta = TREADLE.upRad * (1 - clamp01(pedal01));
    treadle.rotation.z = theta;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    foot.set(TREADLE.hingeX + TREADLE.attach.x * c - TREADLE.attach.y * s, TREADLE.hingeY + TREADLE.attach.x * s + TREADLE.attach.y * c, pinZ);
    pin.set(ax.x + GRINDSTONE.crankRadius * Math.cos(angleRad), ax.y + GRINDSTONE.crankRadius * Math.sin(angleRad), pinZ);
    dir.subVectors(pin, foot);
    const len = dir.length();
    pitman.position.copy(foot);
    pitman.quaternion.setFromUnitVectors(up, dir.divideScalar(len || 1));
    pitman.scale.set(1, len, 1);
    const w = clamp01(water01);
    water.visible = w >= 0.02;
    water.position.y = WATER_Y.empty + (WATER_Y.full - WATER_Y.empty) * w;
  };
  set({ angleRad: 0, pedal01: 0, water01: 0.8 });
  return { group, set };
}

// ---------------------------------------------------------------- lamps

type Point = readonly [number, number, number];
interface LampSpec {
  /** Where the bracket meets the wall. */
  wall: Point;
  /** The wick: where the flame and the light are. */
  flame: Point;
}
/** The wick's flame stands this far above the pan's floor, where `LampSpec.flame` is. */
const PAN_DROP = 0.022;

/** Bracket, hanger and pan of one lamp: static ironwork. */
function buildLampStatic(batch: StaticBatch, spec: LampSpec): void {
  const wall = v3(spec.wall[0], spec.wall[1], spec.wall[2]);
  const flame = v3(spec.flame[0], spec.flame[1], spec.flame[2]);
  const armEnd = v3(flame.x, wall.y, flame.z);
  const inward = armEnd.clone().sub(wall).normalize();
  // Wall plate, arm, and a brace from lower on the wall to the middle of the arm.
  batch.add('iron', bevelBox(0.012, 0.2, 0.05, 0.003), trs(wall.x - Math.sign(wall.x) * 0.006, wall.y - 0.06, wall.z), { tint: IRON_DARK, vary: 0 });
  rod(batch, 'iron', wall, armEnd.clone().addScaledVector(inward, 0.015), 0.007, IRON_DARK);
  rod(batch, 'iron', v3(wall.x, wall.y - 0.15, wall.z), wall.clone().lerp(armEnd, 0.55), 0.005, IRON_DARK);
  // Hanger: a rod down to a bail over the pan.
  const bailTop = v3(flame.x, flame.y + 0.11, flame.z);
  rod(batch, 'iron', armEnd, bailTop, 0.003, IRON);
  const panY = flame.y - PAN_DROP;
  for (const s of [-1, 1]) rod(batch, 'iron', bailTop, v3(flame.x, panY + 0.012, flame.z + s * 0.04), 0.0025, IRON);
  // Open pan with a wick spout toward the room.
  batch.add('iron', new CylinderGeometry(0.042, 0.03, 0.024, 12), trs(flame.x, panY, flame.z), { tint: IRON_DARK, vary: 0 });
  batch.add('iron', bevelBox(0.03, 0.01, 0.018, 0.002), trs(flame.x - Math.sign(wall.x) * 0.045, panY + 0.008, flame.z), { tint: IRON_DARK, vary: 0 });
}

/** The lamps' flames (one unlit mesh for both) and their lights. */
function buildLamps(): { group: Group; show: BenchBuild['showStation'] } {
  const group = new Group();
  group.name = 'bench:lamps';
  const flames: BufferGeometry[] = [];
  const lights = new Map<string, PointLight>();
  for (const id of ['vise', 'grindstone'] as const) {
    const spec = BENCH_LAMPS[id];
    const [x, y, z] = spec.flame;
    flames.push(new SphereGeometry(0.009, 8, 6).scale(1, 2.4, 1).translate(x, y + 0.012, z));
    const light = new PointLight(BENCH_LAMPS.color, spec.intensity, spec.rangeM, 2);
    light.name = `bench:lamp:${id}`;
    light.position.set(x, y + 0.012, z);
    light.castShadow = false;
    lights.set(id, light);
    group.add(light);
  }
  const merged = mergeGeometries(flames);
  if (!merged) throw new Error('bench lamps: merge failed');
  const each = flames[0]!.index!.count;
  for (const g of flames) g.dispose();
  // Brighter than white so the flame keeps its colour through the tone curve and catches the bloom.
  const flame = new Mesh(merged, new MeshBasicMaterial({ color: new Color(BENCH_LAMPS.color).multiplyScalar(3) }));
  flame.name = 'bench:lamps:flame';
  flame.castShadow = false;
  flame.receiveShadow = false;
  flame.matrixAutoUpdate = false;
  group.add(flame);
  const parts = new Parts();
  parts.own(flame, [{ label: 'vise', count: each }, { label: 'grindstone', count: each }]);
  return {
    group,
    show(id, on) {
      parts.show(id, on);
      lights.get(id)!.intensity = on ? BENCH_LAMPS[id].intensity : 0;
    },
  };
}

// ---------------------------------------------------------------- public builder

export interface BenchBuild {
  props: BenchProps;
  /** Dynamic meshes: add to the scene. */
  group: Group;
  anchors: { vise: Pose; grindstone: Pose };
  /** A Journey finds neither at the start. The lamp stays a light either way: their number never changes. */
  showStation(id: 'vise' | 'grindstone', on: boolean): void;
}

/** Adds the static bench parts to `batch` and builds the dynamic pieces. */
export function buildBench(batch: PartBatch, mats: SmithyMaterials): BenchBuild {
  batch.part('bench', () => buildViseStatic(batch));
  batch.part('grindstone', () => buildGrindstoneStatic(batch));
  buildLampStatic(batch, BENCH_LAMPS.vise);
  buildLampStatic(batch, BENCH_LAMPS.grindstone);

  const group = new Group();
  group.name = 'bench';
  const front = buildViseFront(mats);
  const grind = buildGrindstone(mats);
  const lamps = buildLamps();
  group.add(front, grind.group, lamps.group);

  // Held-tool meshes: one group per tool, invisible (no draw call) unless that tool is in hand.
  const rest = new Map<BenchTool, Pose>();
  const tools = new Map<BenchTool, Group>();
  for (const tool of TOOLS) {
    const g = buildTool(tool, mats);
    rest.set(tool, restPose(g, REST_LAYOUT[tool]));
    g.visible = false;
    tools.set(tool, g);
    group.add(g);
  }
  const rack = buildRack(tools, rest);
  group.add(rack.group);
  const layBack = (tool: BenchTool) => {
    const g = tools.get(tool)!;
    const p = rest.get(tool)!;
    g.position.copy(p.position);
    g.quaternion.copy(p.quaternion);
  };
  for (const tool of TOOLS) layBack(tool);
  let held: BenchTool | null = null;

  const maxOpen = Math.atan2(VISE.openM, VISE.jaw.y);
  const props: BenchProps = {
    viseCamera: { position: v3(...VISE.camera.position), target: v3(...VISE.camera.target) },
    grindCamera: { position: v3(...GRINDSTONE.camera.position), target: v3(...GRINDSTONE.camera.target) },
    holdTool(tool, pose) {
      const next = tool && pose ? tool : null;
      if (next !== held) {
        // Swap which tool shows as the held mesh and which rack copy is collapsed; only on a change.
        if (held) {
          layBack(held);
          tools.get(held)!.visible = false;
          rack.setHidden(held, false);
        }
        if (next) {
          tools.get(next)!.visible = true;
          rack.setHidden(next, true);
        }
        held = next;
      }
      if (next && pose) {
        const g = tools.get(next)!;
        g.position.copy(pose.position);
        g.quaternion.copy(pose.quaternion);
      }
    },
    setVise(open01) {
      // Positive Z rotation swings the jaw top toward -X.
      front.rotation.z = maxOpen * clamp01(open01);
    },
    setGrindstone: grind.set,
  };

  // Vise: bar local +X = world +Z, +Y up (so local Z = world -X). Grindstone: +X along the axle, +Y the rim normal.
  const vise = poseFrom(v3(VISE.jaw.x, VISE.jaw.y, VISE.jaw.z), v3(0, 0, 1), v3(0, 1, 0));
  const rim = poseFrom(v3(GRINDSTONE.rim.x, GRINDSTONE.rim.y, GRINDSTONE.rim.z), v3(0, 0, 1), v3(Math.sin(RIM_ANGLE), Math.cos(RIM_ANGLE), 0));
  const showStation: BenchBuild['showStation'] = (id, on) => {
    lamps.show(id, on);
    for (const one of id === 'vise' ? [front, rack.group] : [grind.group]) one.visible = on;
  };
  return { props, group, anchors: { vise, grindstone: rim }, showStation };
}
