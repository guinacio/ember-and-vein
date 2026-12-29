/**
 * M5 heat-treatment props: temper plate on the hearth edge, a magnet on a chain beside the hearth,
 * and a lidded oil quench pot beside the water tub. Data and meshes only: they publish
 * interactables, billet anchors and colliders, and animate from WorldVisualState.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FloorBox, Interactable, InteractableId, Pose, WorldVisualState } from '../contracts/world';
import { OIL_POT, PLATE, MAGNET } from './layout';
import { boxUV, trs } from './kit';
import { TILES, type SmithyMaterials } from './materials';

/** Plate temperature (K) where the glow starts and where it is a full dull red. */
export const PLATE_GLOW_K = { from: 760, full: 1000 } as const;
const PLATE_AMBIENT_K = 293;
/** How far the magnet swings toward the smith at full pull. */
const MAX_SWING = (28 * Math.PI) / 180;

/** Round 6 F3: the smith's eye leant over the temper plate: near and high enough that a finger's width of colour shows. */
export const PLATE_VIEW = {
  position: new Vector3((PLATE.minX + PLATE.maxX) / 2 + 0.06, PLATE.baseY + 0.42, PLATE.maxZ + 0.1),
  target: new Vector3((PLATE.minX + PLATE.maxX) / 2, PLATE.baseY + PLATE.thickness, (PLATE.minZ + PLATE.maxZ) / 2 + 0.01),
} as const;

/** Footprints of the oil pot and the magnet's post (the plate sits on the hearth, which has its own). */
export const QUENCH_COLLIDERS: readonly FloorBox[] = [
  { minX: OIL_POT.x - OIL_POT.radius - 0.02, maxX: OIL_POT.x + OIL_POT.radius + 0.02, minZ: OIL_POT.z - OIL_POT.radius - 0.02, maxZ: OIL_POT.z + OIL_POT.radius + 0.02 },
  { minX: MAGNET.x - 0.04, maxX: MAGNET.x + 0.04, minZ: MAGNET.postZ - 0.04, maxZ: MAGNET.postZ + 0.04 },
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Merges prepared (tinted, box-UV'd) pieces into one geometry. */
function merged(pieces: { geo: BufferGeometry; m: Matrix4; tint: number }[], tile: [number, number]): BufferGeometry {
  const out: BufferGeometry[] = [];
  const c = new Color();
  for (const { geo, m, tint } of pieces) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    boxUV(g, tile[0], tile[1]);
    g.applyMatrix4(m);
    c.set(tint);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new BufferAttribute(col, 3));
    out.push(g);
  }
  return mergeGeometries(out, false);
}

function shadowed(mesh: Mesh, cast = true): Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

function proxy(name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: MeshBasicMaterial): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.name = `proxy:${name}`;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** A single flame tongue: tapered, soft yellow base to red tip (vertex colours, additive). */
function flameGeometry(): BufferGeometry {
  const pieces: BufferGeometry[] = [];
  const tongues = [
    { x: 0, z: 0, h: 0.15, w: 0.05, a: 0 },
    { x: 0.05, z: 0.03, h: 0.1, w: 0.04, a: 1.2 },
    { x: -0.05, z: 0.02, h: 0.11, w: 0.04, a: 2.4 },
    { x: 0.015, z: -0.06, h: 0.09, w: 0.035, a: 0.6 },
    { x: -0.035, z: -0.04, h: 0.08, w: 0.035, a: 1.9 },
  ];
  for (const t of tongues) {
    const g = new BufferGeometry();
    const pos = new Float32Array([-t.w, 0, 0, t.w, 0, 0, t.w * 0.45, t.h * 0.55, 0, -t.w * 0.45, t.h * 0.55, 0, 0, t.h, 0]);
    const col = new Float32Array([
      1, 0.6, 0.12, 1, 0.6, 0.12, 0.9, 0.3, 0.05, 0.9, 0.3, 0.05, 0.45, 0.05, 0.01,
    ]);
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]);
    g.applyMatrix4(trs(t.x, 0, t.z, 0, t.a, 0));
    pieces.push(g.toNonIndexed());
  }
  return mergeGeometries(pieces, false);
}

export interface QuenchProps {
  group: Group;
  interactables: Interactable[];
  colliders: readonly FloorBox[];
  anchors: { oil: Pose; plate: Pose };
  update(dtS: number, state: WorldVisualState): void;
}

export function createQuenchProps(mats: SmithyMaterials, poseOf: (id: 'oil' | 'plate') => Pose): QuenchProps {
  const group = new Group();
  group.name = 'quench';
  const proxyMat = new MeshBasicMaterial({ visible: false });
  const interactables: Interactable[] = [];
  const addProxy = (id: InteractableId, mesh: Mesh) => {
    group.add(mesh);
    interactables.push({ id, object: mesh });
  };

  // ---- temper plate: ~25 mm wrought-iron slab on the hearth capstone's left shoulder, dull-red glow when hot.
  const plateMat = new MeshStandardMaterial({ color: 0x2c2a29, roughness: 0.78, metalness: 0.55, emissive: new Color(0x8a1204), emissiveIntensity: 0 });
  const pw = PLATE.maxX - PLATE.minX;
  const pd = PLATE.maxZ - PLATE.minZ;
  const plate = shadowed(new Mesh(new BoxGeometry(pw, PLATE.thickness, pd), plateMat));
  plate.name = 'plate:iron';
  plate.position.set((PLATE.minX + PLATE.maxX) / 2, PLATE.baseY + PLATE.thickness / 2, (PLATE.minZ + PLATE.maxZ) / 2);
  group.add(plate);
  addProxy('plate', proxy('plate', pw + 0.04, 0.14, pd + 0.04, plate.position.x, PLATE.baseY + 0.06, plate.position.z, proxyMat));

  // ---- magnet on a chain, hung from an iron arm on a short floor post by the hearth corner.
  const m = MAGNET;
  const frame = shadowed(new Mesh(merged([
    { geo: new BoxGeometry(0.05, m.armY, 0.05), m: trs(m.x, m.armY / 2, m.postZ), tint: 0x4a4644 },
    { geo: new BoxGeometry(0.03, 0.03, m.z - m.postZ + 0.04), m: trs(m.x, m.armY - 0.015, (m.z + m.postZ) / 2 + 0.01), tint: 0x4a4644 },
    { geo: new TorusGeometry(0.014, 0.004, 6, 12), m: trs(m.x, m.armY - 0.035, m.z, Math.PI / 2, 0, 0), tint: 0x5a5450 },
  ], TILES.iron), mats.iron));
  frame.name = 'magnet:frame';
  group.add(frame);

  // Pivot at the hook; everything below swings as one rigid pendulum.
  const pivot = new Group();
  pivot.name = 'magnet:pivot';
  pivot.position.set(m.x, m.armY - 0.045, m.z);
  group.add(pivot);
  const chainLen = m.chainLen;
  const links: { geo: BufferGeometry; m: Matrix4; tint: number }[] = [];
  const nLinks = 6;
  for (let i = 0; i < nLinks; i++) {
    const link = new TorusGeometry(0.011, 0.0028, 5, 10);
    links.push({ geo: link, m: trs(0, -(i + 0.5) * (chainLen / nLinks), 0, 0, i % 2 ? Math.PI / 2 : 0, 0), tint: 0x6a645e });
  }
  // Horseshoe magnet: a half-ring of iron with two red-painted pole ends pointing down.
  const my = -chainLen - 0.03;
  links.push({ geo: new TorusGeometry(0.022, 0.0075, 7, 16, Math.PI), m: trs(0, my + 0.0, 0, 0, 0, 0), tint: 0x6e6b69 });
  links.push({ geo: new BoxGeometry(0.015, 0.03, 0.017), m: trs(-0.022, my - 0.015, 0), tint: 0x6e6b69 });
  links.push({ geo: new BoxGeometry(0.015, 0.03, 0.017), m: trs(0.022, my - 0.015, 0), tint: 0x6e6b69 });
  links.push({ geo: new BoxGeometry(0.016, 0.012, 0.018), m: trs(-0.022, my - 0.035, 0), tint: 0xb8b2ac });
  links.push({ geo: new BoxGeometry(0.016, 0.012, 0.018), m: trs(0.022, my - 0.035, 0), tint: 0xb8b2ac });
  const magnet = shadowed(new Mesh(merged(links, TILES.iron), mats.iron));
  magnet.name = 'magnet:body';
  pivot.add(magnet);
  // Generous invisible target (12 cm) that stays put: riding the pendulum, the pull would swing it out from under
  // the reticle, drop the pull and swing it back. It reaches toward the smith to cover the fully swung magnet too.
  const reach = -(my - 0.01);
  const swungZ = reach * Math.sin(MAX_SWING);
  const swungY = reach * (1 - Math.cos(MAX_SWING));
  addProxy('magnet', proxy('magnet', 0.12, 0.12 + swungY, 0.12 + swungZ, m.x, pivot.position.y - reach + swungY / 2, m.z + swungZ / 2, proxyMat));

  // ---- oil pot: deep iron pot, lid propped open on a back hinge, dark amber oil near the top.
  const o = OIL_POT;
  const profile = [
    new Vector2(0.0, 0), new Vector2(o.radius - 0.02, 0), new Vector2(o.radius, 0.03),
    new Vector2(o.radius + 0.004, o.height * 0.5), new Vector2(o.radius, o.height - 0.012),
    new Vector2(o.radius + 0.012, o.height), new Vector2(o.radius - 0.012, o.height),
    new Vector2(o.radius - 0.012, o.height - 0.02), new Vector2(o.radius - 0.016, o.floorY), new Vector2(0.0, o.floorY),
  ];
  const pot = new LatheGeometry(profile, 28);
  const hingeZ = o.z - o.radius - 0.006;
  const lidTilt = (100 * Math.PI) / 180; // propped past vertical, leaning back against the wall side
  const lidDisc = new CylinderGeometry(o.radius + 0.008, o.radius + 0.008, 0.014, 24);
  const potMesh = shadowed(new Mesh(merged([
    { geo: pot, m: trs(o.x, 0, o.z), tint: 0x59534e },
    { geo: new TorusGeometry(o.radius + 0.004, 0.006, 6, 28), m: trs(o.x, o.height * 0.82, o.z, Math.PI / 2, 0, 0), tint: 0x3d3835 },
    { geo: new BoxGeometry(0.04, 0.02, 0.02), m: trs(o.x, o.height - 0.01, hingeZ - 0.004), tint: 0x3d3835 },
    { geo: new BoxGeometry(0.035, 0.012, 0.05), m: trs(o.x + o.radius + 0.03, o.height - 0.05, o.z), tint: 0x3d3835 },
  ], TILES.iron), mats.iron));
  potMesh.name = 'oil:pot';
  group.add(potMesh);

  // Lid: disc rotated about the hinge line (parallel to X at the back rim).
  const lid = shadowed(new Mesh(merged([
    { geo: lidDisc, m: trs(0, 0.007, o.radius + 0.008), tint: 0x4d4743 },
    { geo: new BoxGeometry(0.05, 0.012, 0.02), m: trs(0, 0.018, 2 * o.radius + 0.01), tint: 0x3d3835 },
  ], TILES.iron), mats.iron));
  lid.name = 'oil:lid';
  lid.position.set(o.x, o.height, hingeZ);
  // Closed lid lies toward +z of the hinge; rotating about X by -lidTilt raises it behind the pot.
  lid.rotation.x = -lidTilt;
  group.add(lid);

  const oilMat = new MeshStandardMaterial({ color: 0x2a1604, roughness: 0.12, metalness: 0, envMapIntensity: 0.9 });
  const oil = new Mesh(new CircleGeometry(o.radius - 0.016, 28), oilMat);
  oil.name = 'oil:surface';
  oil.rotation.x = -Math.PI / 2;
  oil.position.set(o.x, o.surfaceY, o.z);
  oil.receiveShadow = true;
  group.add(oil);

  const flameGeo = flameGeometry();
  const flameMat = new MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false,
  });
  const flames: Mesh[] = [0, 1].map((i) => {
    const f = new Mesh(flameGeo, flameMat);
    f.name = `oil:flame${i}`;
    f.position.set(o.x, o.surfaceY + 0.002, o.z);
    f.rotation.y = i * 0.9;
    f.visible = false;
    f.castShadow = false;
    f.frustumCulled = false;
    group.add(f);
    return f;
  });

  addProxy('oil', proxy('oil', 2 * o.radius + 0.01, o.height + 0.12, 2 * o.radius + 0.01, o.x, (o.height + 0.12) / 2, o.z, proxyMat));

  // ---- animation state (no per-frame allocation)
  let swing = 0;
  let swingV = 0;
  const OMEGA = 9; // critically damped spring toward the pull angle

  function update(dtS: number, s: WorldVisualState): void {
    const pull = s.magnetPull01 ?? 0;
    const t = s.timeS;
    // Hangs with a small idle sway; pull swings it toward +z (rotation about -X sends the bottom to +z).
    const sway = (1 - pull) * 0.03 * Math.sin(t * 1.7);
    const target = pull * MAX_SWING + sway;
    const dt = Math.min(dtS, 0.05);
    swingV += (OMEGA * OMEGA * (target - swing) - 2 * OMEGA * swingV) * dt;
    swing += swingV * dt;
    pivot.rotation.x = -swing;
    pivot.rotation.z = (1 - pull) * 0.012 * Math.sin(t * 1.3 + 1);

    const k = s.plateK ?? PLATE_AMBIENT_K;
    plateMat.emissiveIntensity = smooth(PLATE_GLOW_K.from, PLATE_GLOW_K.full, k) * 0.9;

    const flare = s.flare01 ?? 0;
    const on = flare > 0.01;
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      f.visible = on;
      if (!on) continue;
      const n = 0.75 + 0.25 * Math.sin(t * (11 + 5 * i) + i * 2.1) * Math.sin(t * 7.3 + i);
      f.scale.set(0.8 + 0.5 * flare, flare * (0.5 + 1.1 * n), 0.8 + 0.5 * flare);
      f.rotation.y = i * 0.9 + t * (0.8 - 1.6 * i);
    }
    flameMat.opacity = on ? Math.min(1, 0.35 + flare) : 0;
  }

  return {
    group,
    interactables,
    colliders: QUENCH_COLLIDERS,
    anchors: { oil: poseOf('oil'), plate: poseOf('plate') },
    update,
  };
}
