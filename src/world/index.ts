/**
 * The smithy: a small ruined highland stone workshop at dusk (doc 02 §2.1).
 * See layout.ts for the floor plan.
 */
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Fog,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { BilletAnchorId, CreateSmithy, FloorBox, Interactable, InteractableId, Pose, SmithyWorld, WorldVisualState } from '../contracts/world';
import { createSurfaceUniforms } from '../render';
import { buildDoorLeaf, buildOutside, buildRoof, buildWalls, floorGeometry } from './architecture';
import { buildBellows } from './bellows';
import { BENCH_PROXIES, buildBench, GRINDSTONE_COLLIDER, VISE_COLLIDER_MIN_X } from './bench';
import { quenchRipples } from './water';
import { createEffects } from './effects';
import { createOffcutProps } from './offcut';
import { buildCoalBed, buildHearthMasonry, buildHood, buildHoodFrame, createFireLights } from './hearth';
import { boxUV, trs } from './kit';
import { ANVIL, ANVIL_GEOMETRY, BAR_POSES, BELLOWS, HEARTH, OIL_POT, PLATE, RACK, ROOM, SPAWN, TUB } from './layout';
import { createDuskLights, createEnvironment, SUN_DIR } from './lighting';
import { PartBatch } from './workshop/parts';
import { keepRoom } from './workshop/room';
import { createMaterials, TILES, type SmithyMaterials } from './materials';
import { addBlob, buildAnvil, buildDressing, buildRack, buildTub, createBlobMaterial, hammerParts, tongsParts, type ToolParts } from './props';
import { mulberry32 } from './rng';
import { smithyTextures } from './textures';
import { createPatternTrim } from './patternTrim';
import { createQuenchProps, QUENCH_COLLIDERS } from './quench';

export { ROOM, HEARTH, ANVIL, TUB, RACK, BELLOWS, BAR_POSES } from './layout';

/** Footprints the player cannot enter (true prop extents; the game adds its body radius). */
export const COLLIDERS: readonly FloorBox[] = [
  { minX: HEARTH.minX - 0.06, maxX: HEARTH.maxX + 0.06, minZ: ROOM.minZ, maxZ: HEARTH.maxZ + 0.06 }, // hearth
  { minX: ROOM.minX, maxX: HEARTH.minX - 0.06, minZ: ROOM.minZ, maxZ: -1.4 }, // bellows + lever
  { minX: ANVIL.x - 0.56, maxX: ANVIL.x + 0.27, minZ: ANVIL.z - 0.27, maxZ: ANVIL.z + 0.27 }, // anvil + stump
  { minX: TUB.x - 0.33, maxX: TUB.x + 0.33, minZ: TUB.z - 0.33, maxZ: TUB.z + 0.33 }, // slack tub
  { minX: RACK.minX - 0.05, maxX: 2.15, minZ: ROOM.minZ, maxZ: RACK.maxZ + 0.06 }, // rack + leaning stock
  { minX: VISE_COLLIDER_MIN_X, maxX: ROOM.maxX, minZ: -1.1, maxZ: 0.6 }, // workbench + leg vise
  GRINDSTONE_COLLIDER, // treadle grindstone, frame and trough
  { minX: ROOM.minX, maxX: -1.4, minZ: 1.7, maxZ: ROOM.maxZ }, // barrel + sacks
  { minX: ROOM.minX, maxX: -2.44, minZ: -0.98, maxZ: -0.32 }, // coal box
  { minX: 2.4, maxX: ROOM.maxX, minZ: 1.5, maxZ: ROOM.maxZ }, // fallen rubble
  ...QUENCH_COLLIDERS, // oil pot, magnet post
];

/** Raycast proxies (generous, and enclosing the billet where it rests). */
const PROXIES: Record<Exclude<InteractableId, 'oil' | 'plate' | 'magnet'>, { min: [number, number, number]; max: [number, number, number] }> = {
  // Down over its front: with a bar in the tongs, whoever looks at the stones means the fire behind them.
  // M5: starts past the temper plate on the capstone's left shoulder, which has its own proxy; nearest hit wins.
  hearth: { min: [PLATE.maxX + 0.04, 0.1, ROOM.minZ + 0.05], max: [HEARTH.maxX + 0.02, 1.35, HEARTH.maxZ + 0.12] },
  bellows: { min: [ROOM.minX + 0.05, 0.3, ROOM.minZ + 0.05], max: [HEARTH.minX - 0.04, 1.6, -1.3] },
  anvil: { min: [ANVIL.x - 0.6, 0.45, ANVIL.z - 0.2], max: [ANVIL.x + 0.3, 1.0, ANVIL.z + 0.2] },
  tub: { min: [TUB.x - 0.36, 0, TUB.z - 0.36], max: [TUB.x + 0.36, 0.95, TUB.z + 0.36] },
  rack: { min: [RACK.minX - 0.05, 0.55, ROOM.minZ + 0.02], max: [RACK.maxX + 0.05, 1.15, RACK.maxZ + 0.1] },
  vise: BENCH_PROXIES.vise,
  grindstone: BENCH_PROXIES.grindstone,
};

function pose(id: keyof typeof BAR_POSES): Pose {
  const { tang, dir } = BAR_POSES[id];
  const x = new Vector3(dir[0], dir[1], dir[2]).normalize();
  // Keep the bar's thickness axis (local Y) as close to world up as its direction allows.
  const z = new Vector3().crossVectors(x, new Vector3(0, 1, 0));
  if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
  z.normalize();
  const y = new Vector3().crossVectors(z, x).normalize();
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  return { position: new Vector3(tang[0], tang[1], tang[2]), quaternion: q };
}

/** Builds a tool group from part builders, with materials from the palette. */
function toolGroup(name: string, mats: SmithyMaterials, build: (out: ToolParts) => void): Group {
  const group = new Group();
  group.name = name;
  build({
    add(key, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
      const k = key as keyof SmithyMaterials;
      const material: Material = mats[k];
      const tile = TILES[k] ?? [0.3, 0.3];
      boxUV(geo, tile[0], tile[1]);
      const n = geo.getAttribute('position').count;
      const tint = new Color(k === 'timber' ? 0xb8a690 : k === 'iron' ? 0xd2caca : 0xffffff);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([tint.r, tint.g, tint.b], i * 3);
      geo.setAttribute('color', new BufferAttribute(col, 3));
      const mesh = new Mesh(geo as BufferGeometry, material);
      mesh.applyMatrix4(trs(x, y, z, rx, ry, rz));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    },
  });
  return group;
}

export const createSmithy: CreateSmithy = (): SmithyWorld => {
  const rng = mulberry32(20261207);
  const scene = new Scene();
  scene.name = 'smithy';
  scene.fog = new Fog(new Color(0x1a2130), 25, 260);
  scene.environment = createEnvironment();
  scene.environmentIntensity = 1.1;

  const textures = smithyTextures(ROOM);
  const surface = createSurfaceUniforms();
  surface.uForgePos.value.set(HEARTH.fire.x, HEARTH.fire.y + 0.25, HEARTH.fire.z + 0.1);
  surface.uSootPos.value.set(HEARTH.fire.x, 1.7, ROOM.minZ + 0.05);
  surface.uSootRadii.value.set(1.25, 1.9, 1.0);
  const mats = createMaterials(textures, surface);

  // ---- static geometry, merged per material
  const batch = new PartBatch(rng);
  for (const key of Object.keys(TILES) as (keyof SmithyMaterials)[]) {
    if (key === 'water' || key === 'ground') continue;
    batch.define(key, mats[key], TILES[key], key === 'floor' ? { cast: false, receive: true } : { cast: true, receive: true });
  }
  batch.define('blob', createBlobMaterial(), [1, 1], { cast: false, receive: false });

  buildWalls(batch, rng);
  batch.add('floor', floorGeometry(), undefined, { keepUV: true, vary: 0 });
  const roofGap = buildRoof(batch, rng);
  batch.part('door', () => buildDoorLeaf(batch, rng));
  buildHearthMasonry(batch, rng);
  buildHoodFrame(batch);
  batch.part('hood', () => buildHood(batch));
  buildAnvil(batch, rng);
  const water = buildTub(batch, rng, mats.water);
  buildRack(batch, rng);
  buildDressing(batch, rng);
  const bellows = buildBellows(batch, { timber: mats.timber, leather: mats.leather, iron: mats.iron });
  const bench = buildBench(batch, mats);

  // Soft contact shadows under everything that stands on the floor.
  addBlob(batch, ANVIL.x, ANVIL.z, 0.75, 0.75);
  addBlob(batch, TUB.x, TUB.z, 0.85, 0.85);
  addBlob(batch, OIL_POT.x, OIL_POT.z, 0.55, 0.55);
  addBlob(batch, (RACK.minX + RACK.maxX) / 2, (RACK.minZ + RACK.maxZ) / 2, 1.0, 0.65);
  addBlob(batch, (BELLOWS.hingeX + BELLOWS.tailX) / 2, BELLOWS.z, 1.2, 0.7);
  addBlob(batch, (HEARTH.minX + HEARTH.maxX) / 2, HEARTH.maxZ, 1.7, 0.35);
  addBlob(batch, -2.62, 2.0, 0.7, 0.7);
  addBlob(batch, -1.85, 2.12, 0.95, 0.55);
  addBlob(batch, -2.72, -0.65, 0.7, 0.8);
  addBlob(batch, ROOM.maxX - 0.25, -0.25, 0.75, 1.9);

  const staticRoot = new Group();
  staticRoot.name = 'static';
  batch.build(staticRoot);
  scene.add(staticRoot);

  // ---- dynamic pieces
  const coals = buildCoalBed(rng);
  scene.add(coals.mesh, water, bellows.group, bench.group);
  const fire = createFireLights(scene);
  const lights = createDuskLights(scene);
  const sky = buildOutside(scene, mats.ground, SUN_DIR, textures.valley);

  const tubPose = pose('tub');
  const steamAt = tubPose.position.clone().addScaledVector(new Vector3(...BAR_POSES.tub.dir).normalize(), 0.09);
  const ripples = quenchRipples(mats.water, steamAt.x - TUB.x, steamAt.z - TUB.z);
  const effects = createEffects(scene, { x: steamAt.x, y: TUB.waterY, z: steamAt.z });
  const offcuts = createOffcutProps(scene);

  // ---- interactables
  const proxyMat = new MeshBasicMaterial({ visible: false });
  const interactables: Interactable[] = (Object.keys(PROXIES) as (keyof typeof PROXIES)[]).map((id) => {
    const { min, max } = PROXIES[id];
    const mesh = new Mesh(new BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]), proxyMat);
    mesh.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    mesh.name = `proxy:${id}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    scene.add(mesh);
    return { id, object: mesh };
  });

  const quench = createQuenchProps(mats, pose);
  scene.add(quench.group);
  interactables.push(...quench.interactables);

  const billetAnchors: Record<BilletAnchorId, Pose> = {
    rack: pose('rack'),
    hearth: pose('hearth'),
    anvil: pose('anvil'),
    tub: tubPose,
    oil: quench.anchors.oil,
    plate: quench.anchors.plate,
    vise: bench.anchors.vise,
    grindstone: bench.anchors.grindstone,
  };
  const anvilBarCentreX = BAR_POSES.anvil.tang[0] + 0.17;
  const anvilCamera = {
    position: new Vector3(anvilBarCentreX + 0.04, 1.26, ANVIL.z + 0.46),
    target: new Vector3(anvilBarCentreX, 0.8, ANVIL.z - 0.04),
  };

  const hammer = toolGroup('hammer', mats, (out) => hammerParts(out));
  const tongs = toolGroup('tongs', mats, (out) => tongsParts(out));

  const forgeColor = new Color();
  scene.updateMatrixWorld(true);
  keepRoom(scene, { parts: batch.parts, mats, textures, roofGap, lights, mouth: fire.mouth, sky, showStation: bench.showStation });

  return {
    scene,
    interactables,
    colliders: COLLIDERS,
    walkBounds: { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ },
    spawn: { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw },
    billetAnchors,
    anvilCamera,
    anvil: ANVIL_GEOMETRY,
    hammer,
    tongs,
    patternTrim: createPatternTrim(mats.oak),
    bench: bench.props,
    update(dtS: number, s: WorldVisualState) {
      const { color, power } = fire.update(dtS, s.timeS, s.fire01, s.bedK, s.airflow01, s.kindling01 ?? 0);
      forgeColor.copy(color).multiplyScalar(Math.sqrt(power) * .55);
      surface.uTimeS.value = s.timeS;
      surface.uForgeColor.value.copy(forgeColor);
      coals.uniforms.uBedK.value = s.bedK;
      coals.uniforms.uFire.value = s.fire01;
      coals.uniforms.uAir.value = s.airflow01;
      coals.uniforms.uTime.value = s.timeS;
      bellows.update(s.bellows01);
      quench.update(dtS, s);
      effects.update(dtS, s.timeS, s.fire01, s.bedK, s.airflow01, s.boil01, s.kindling01 ?? 0);
      offcuts.update(dtS);
      const n = mats.water.normalMap;
      if (n) {
        n.offset.x = (n.offset.x + dtS * (0.006 + 0.05 * s.boil01)) % 1;
        n.offset.y = (n.offset.y + dtS * (0.004 + 0.04 * s.boil01)) % 1;
      }
      mats.water.normalScale.setScalar(.06 + .22 * s.boil01);
      ripples(s.timeS, s.boil01, power);
      scene.environmentIntensity = 1.1 + 0.3 * Math.min(1, power);
    },
    reflectBar(centreM, halfLengthM, intensity) {
      const anchor = billetAnchors.anvil.position;
      surface.uHotBar.value.set(anchor.x + centreM, anchor.z, halfLengthM, intensity);
    },
    burstSparks(at: Vector3, count: number, tempK: number, direction?: Vector3) {
      effects.burstSparks(at, count, tempK, direction);
    },
    dropOffcut: (offcut, barWorld) => offcuts.drop(offcut, barWorld),
  };
};
