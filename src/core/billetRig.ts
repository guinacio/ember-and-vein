/** The bar in the world: its mesh, the tongs, and where they sit. The shape itself lives in the workpiece store. */
import * as THREE from 'three';
import { BILLET, IMMERSION_FROM, OIL_REACH_M, PLATE_CONTACT_M, STOCK, TEMP_K } from '../contracts/constants';
import type { SimSnapshot } from '../contracts/sim';
import type { SmithyWorld } from '../contracts/world';
import type { PieceLocation } from '../contracts/workpiece';
import { forge } from '../forge';
import { sectionCentre, sectionScale } from '../forge/shape';
import { createBilletView } from '../render';
import type { WorkpieceStore } from './workpiece';

/** Camera-space pose of a bar carried in the left hand. */
const HELD_POSITION = new THREE.Vector3(-0.24, -0.25, -0.46);
const HELD_ROTATION = new THREE.Quaternion().setFromUnitVectors(
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0.5, 0.14, -0.855).normalize(),
);

/** Where the bar meets the oil, from the tang: the oil anchor plunges stock from IMMERSION_FROM.oil on. */
const OIL_ENTRY_M = IMMERSION_FROM.oil * STOCK.lengthM;

/** The span of the bar, from the tang, that lies on a flat top (the anvil face, the temper plate); null elsewhere. */
function restingSpan(location: PieceLocation, lengthM: number): { fromM: number; toM: number } | null {
  if (location === 'anvil') return { fromM: lengthM * IMMERSION_FROM.anvil, toM: lengthM };
  if (location === 'plate') return PLATE_CONTACT_M;
  return null;
}

export function createBilletRig(world: SmithyWorld, store: WorkpieceStore) {
  const buffers = forge.createMeshBuffers();
  const shapeOf = () => store.piece().shape;
  forge.writeMesh(shapeOf(), buffers);

  const view = createBilletView(buffers);
  const root = new THREE.Group();
  const roll = new THREE.Group();
  roll.add(view.mesh, world.tongs, world.patternTrim);
  root.add(roll);
  // Approximate the glowing surface by a light at its radiance-weighted centre.
  const spill = new THREE.PointLight(0xff5720, 0, 1.65, 2);
  spill.name = 'billet:spill';
  root.add(spill);
  world.scene.add(root);

  let onAnvil = false;
  const axis = new THREE.Vector3();
  const inspectTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), .14);
  const changed = () => {
    forge.writeMesh(shapeOf(), buffers);
    view.markGeometryChanged();
  };
  store.subscribe((change) => {
    if (change === 'shape') changed();
    if (change !== 'replaced') return;
    world.patternTrim.visible = false;
    spill.intensity = 0;
    world.reflectBar(0, 0, 0);
    changed();
    // The old bar's glow and temper colours must not carry over while the worker catches up.
    const none = new Float32Array(BILLET.stations);
    view.setHeat(new Float32Array(BILLET.stations).fill(TEMP_K.ambient), none, none);
    view.setTemper(none);
  });

  const extent = (station: number, rollRad: number, scale = 1) => {
    const shape = shapeOf();
    const u = sectionCentre(shape, station, 0, scale);
    const v = sectionCentre(shape, station, 1, scale);
    const cos = Math.cos(rollRad);
    const sin = Math.sin(rollRad);
    let min = Infinity;
    let max = -Infinity;
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (station * BILLET.radial + j) * 2;
      const y = (shape.section[k + 1]! * scale + v) * cos - (shape.section[k]! * scale + u) * sin;
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    return { min, max, lateral: u * cos + v * sin };
  };

  const stationAt = (atM: number) => {
    const shape = shapeOf();
    let end = 0;
    for (let i = 0; i < BILLET.stations; i++) {
      end += shape.ds[i]!;
      if (atM <= end) return i;
    }
    return BILLET.stations - 1;
  };

  return {
    stationAt,
    extent,
    mesh: view.mesh,
    previewCut: view.previewCut,
    /** World point on top of the bar, for the hammer to land on. Assumes it is on the anvil. */
    surfacePoint(atM: number, rollRad: number, target: THREE.Vector3): THREE.Vector3 {
      const shape = shapeOf();
      root.updateMatrixWorld();
      const { max, lateral } = extent(stationAt(atM), rollRad, sectionScale(shape, forge.lengthM(shape) - atM));
      return root.localToWorld(target.set(atM, max, lateral));
    },

    place(location: PieceLocation, camera: THREE.PerspectiveCamera, rollRad: number,
      completed = false, inspectRoll: number | null = null, grip = true) {
      const shape = shapeOf();
      if (onAnvil && location !== 'anvil') world.reflectBar(0, 0, 0);
      onAnvil = location === 'anvil';
      const display = completed && (location === 'held' || location === 'rack' || onAnvil);
      world.patternTrim.visible = display && grip;
      // Leave the work visible even when the player has trimmed the bar short.
      if (world.patternTrim.visible) world.patternTrim.scale.x = Math.min(1, forge.lengthM(shape) / STOCK.lengthM);
      roll.rotation.x = inspectRoll ?? (display && !onAnvil ? (location === 'rack' ? 0 : -1.02) : rollRad);
      world.tongs.visible = !display && location !== 'rack' && inspectRoll === null;
      root.scale.setScalar(1);
      if (location === 'held') {
        camera.updateMatrixWorld();
        if (inspectRoll !== null) {
          // Centre the real mesh in a close camera-space preview. Fit even
          // narrow screens without moving the player or changing the stock.
          const length = forge.lengthM(shape);
          const depth = .18;
          const height = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          const scale = height * Math.min(1.4, camera.aspect * .72) / (length + .014);
          root.scale.setScalar(scale);
          root.position.set(-.5 * (length-.014) * scale, 0, 0).applyQuaternion(inspectTilt);
          root.position.z = -depth;
          root.position.applyMatrix4(camera.matrixWorld);
          root.quaternion.copy(camera.quaternion).multiply(inspectTilt);
          return;
        }
        root.position.copy(HELD_POSITION).applyMatrix4(camera.matrixWorld);
        root.quaternion.copy(camera.quaternion).multiply(HELD_ROTATION);
        return;
      }
      const anchor = world.billetAnchors[location];
      root.position.copy(anchor.position);
      if (world.patternTrim.visible && location === 'rack') root.position.y += .008;
      root.quaternion.copy(anchor.quaternion);
      const length = forge.lengthM(shape);
      const rest = restingSpan(location, length);
      if (rest) {
        // Rest the lowest part of the bar that lies over the face (or the plate) on it.
        // Account for the decorative grip while rolling a completed piece.
        let lowest = world.patternTrim.visible ? -(.018 * Math.abs(Math.cos(rollRad)) + .0195 * Math.abs(Math.sin(rollRad))) : 0;
        for (let i = stationAt(rest.fromM); i <= stationAt(rest.toM); i++) lowest = Math.min(lowest, extent(i, rollRad).min);
        root.position.y -= lowest;
      }
      if (location === 'oil') {
        // A drawn-out bar slides back up its own axis so only its last OIL_REACH_M goes under: the tip stays off the pot floor.
        const back = Math.max(0, length - OIL_ENTRY_M - OIL_REACH_M);
        root.position.addScaledVector(axis.set(1, 0, 0).applyQuaternion(anchor.quaternion), -back);
      }
    },

    showHeat(snapshot: SimSnapshot) {
      const shape = shapeOf();
      let x = 0, flux = 0, moment = 0, secondMoment = 0, temperature = 0;
      for (let i = 0; i < BILLET.stations; i++) {
        const ds = shape.ds[i]!;
        const heat = Math.max(0, (snapshot.surfaceK[i]! - TEMP_K.faintRed) / 700);
        const weight = ds * heat ** 4 * (1 - .45 * snapshot.scale01[i]!);
        flux += weight;
        const centre = x + ds / 2;
        moment += weight * centre;
        secondMoment += weight * (centre * centre + ds * ds / 12);
        temperature += weight * heat;
        x += ds;
      }
      if (onAnvil) {
        const centre = flux > 0 ? moment / flux : 0;
        // A uniformly glowing segment of half-length L has variance L²/3.
        const variance = flux > 0 ? secondMoment / flux - centre * centre : 0;
        const halfLength = Math.sqrt(3 * Math.max(0, variance));
        world.reflectBar(centre, halfLength * .85, Math.min(1.45, flux / Math.max(.04, halfLength)));
      }
      spill.intensity = Math.min(.16, flux * (onAnvil ? .18 : .42));
      if (flux > 0) {
        spill.position.set(moment / flux, .035, 0);
        spill.color.setRGB(1, .035 + .18 * temperature / flux, .028 * temperature / flux);
      }
      const damage = snapshot.crack.map((crack, i) => Math.max(crack, snapshot.burn[i]!));
      view.setHeat(snapshot.surfaceK, snapshot.scale01, damage);
      view.setTemper(snapshot.oxide01);
    },
  };
}
