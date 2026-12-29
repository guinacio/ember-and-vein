/**
 * The bar in the world: its mesh, the tongs, and where they sit. The shape itself lives in the workpiece store.
 *
 * The hierarchy follows the hand: `root` is the held end (on the anvil, the resolved pose and its tilt);
 * `roll` turns about the bar's axis and carries the tongs at the bite; `bar` holds the mesh in material
 * coordinates, turned end for end when the tongs hold the tip. `game/contact.ts` uses the same transform.
 */
import * as THREE from 'three';
import type { BilletShape } from '../contracts/billet';
import { BILLET, IMMERSION_FROM, OIL_REACH_M, PLATE_CONTACT_M, STOCK, TEMP_K } from '../contracts/constants';
import type { BarPose } from '../contracts/handling';
import type { SimSnapshot } from '../contracts/sim';
import { isBent, newSpine, spineOf } from '../contracts/spine';
import type { SmithyWorld } from '../contracts/world';
import type { Grip, PieceLocation } from '../contracts/workpiece';
import { forge } from '../forge';
import { sectionCentre, sectionScale } from '../forge/shape';
import { pointOnBar, solveContact } from '../game/contact';
import { fromHeld } from '../game/grip';
import { drawnHoles, drawnShape } from './barLook';
import { ANVIL_HOME } from '../game/pose';
import { plateContactM } from '../game/temper';
import { createBilletView, drawnDamage } from '../render';
import type { WorkpieceStore } from './workpiece';

/** Camera-space pose of a bar carried in the left hand. */
const HELD_POSITION = new THREE.Vector3(-0.24, -0.25, -0.46);
const HELD_ROTATION = new THREE.Quaternion().setFromUnitVectors(
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0.5, 0.14, -0.855).normalize(),
);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const ACROSS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

const spine = newSpine();
/** Stands a bent bar so that its slab at `atM` lies where a straight bar's would. */
function straightenAt(bar: THREE.Object3D, shape: Readonly<BilletShape>, atM: number) {
  const { at, m } = spineOf(shape, spine);
  let i = 0, begins = 0;
  while (i < BILLET.stations - 1 && begins + shape.ds[i]! < atM) begins += shape.ds[i++]!;
  const k = i * 9;
  const frame = new THREE.Matrix4().set(
    m[k]!, m[k + 3]!, m[k + 6]!, at[3 * i]! + m[k]! * (atM - begins),
    m[k + 1]!, m[k + 4]!, m[k + 7]!, at[3 * i + 1]! + m[k + 1]! * (atM - begins),
    m[k + 2]!, m[k + 5]!, m[k + 8]!, at[3 * i + 2]! + m[k + 2]! * (atM - begins),
    0, 0, 0, 1,
  ).invert();
  frame.premultiply(new THREE.Matrix4().makeTranslation(atM, 0, 0));
  bar.updateMatrix();
  bar.matrix.multiply(frame).decompose(bar.position, bar.quaternion, bar.scale);
}

/** Where the hand holds the bar this frame, beyond its location. */
export interface Hold {
  /** On the anvil: the resolved pose and the tong end's height from the contact solver. */
  anvil?: { pose: BarPose; heldY: number };
  /**
   * In the hearth: how far the bar is drawn back from where the hearth anchor rests it (m); below 0 a short bar goes
   * deeper (`hearthRigDrawM`, docs/18 H2).
   */
  hearthDrawM?: number;
  /** docs/18 Q1: at the tub or the oil pot, how far the hand holds the bar up out of a full dip (m), along the bath. */
  quenchLiftM?: number;
}

/** The middle of slab `i`, from the tang (m). */
const midOf = (shape: Readonly<BilletShape>, i: number): number => shape.ds.subarray(0, i).reduce((a, b) => a + b, 0) + shape.ds[i]! / 2;
const LEVEL: Readonly<BarPose> = { x: 0, z: 0, tiltRad: 0 };

/** The parts of the bar's transform, shared with tests that check it against the contact solver. */
export function poseBarParts(
  parts: { root: THREE.Object3D; roll: THREE.Object3D; bar: THREE.Object3D },
  origin: THREE.Vector3,
  base: THREE.Quaternion,
  anvil: { pose: BarPose; heldY: number },
  rollRad: number,
  tip: boolean,
  lengthM: number,
) {
  const { pose, heldY } = anvil;
  parts.root.position.set(origin.x + pose.x, origin.y + heldY, origin.z + pose.z);
  parts.root.quaternion.copy(base);
  // Laid across the anvil, the free end lies away from the smith.
  if (pose.across) parts.root.quaternion.multiply(ACROSS);
  parts.root.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -pose.tiltRad));
  parts.root.scale.setScalar(1);
  parts.roll.position.set(0, 0, 0);
  parts.roll.rotation.set(rollRad, 0, 0);
  parts.bar.position.set(tip ? lengthM : 0, 0, 0);
  parts.bar.rotation.set(0, tip ? Math.PI : 0, 0);
}

/** Where the bar meets the oil, from the tang: the oil anchor plunges stock from IMMERSION_FROM.oil on. */
const OIL_ENTRY_M = IMMERSION_FROM.oil * STOCK.lengthM;

/**
 * The span of the bar, from the tang, that lies on the temper plate; null elsewhere. The plate touches it from the
 * held end (`plateContactM`: a long bar's last 30 cm, docs/18 Q3), so with the tip in the tongs that span is mirrored.
 * On the anvil the contact solver (M1) seats the bar instead.
 */
function restingSpan(location: PieceLocation, grip: Readonly<Grip>, lengthM: number): { fromM: number; toM: number } | null {
  if (location !== 'plate') return null;
  const contact = plateContactM(lengthM);
  const a = fromHeld(grip, lengthM, contact.fromM);
  const b = fromHeld(grip, lengthM, contact.toM);
  return { fromM: Math.min(a, b), toM: Math.max(a, b) };
}

export function createBilletRig(world: SmithyWorld, store: WorkpieceStore) {
  const buffers = forge.createMeshBuffers();
  const shapeOf = () => store.piece().shape;
  const draw = () => forge.writeMesh(drawnShape(store.piece()), buffers);
  draw();

  const view = createBilletView(buffers);
  /** The damage drawn per station, refilled each snapshot (`drawnDamage`). */
  const damage = new Float32Array(BILLET.stations);
  const root = new THREE.Group();
  const roll = new THREE.Group();
  const bar = new THREE.Group();
  bar.add(view.mesh, world.patternTrim);
  roll.add(bar, world.tongs);
  root.add(roll);
  // Approximate the glowing surface by a light at its radiance-weighted centre.
  const spill = new THREE.PointLight(0xff5720, 0, 1.65, 2);
  spill.name = 'billet:spill';
  root.add(spill);
  world.scene.add(root);

  const anvilOrigin = new THREE.Vector3(...world.anvil.origin);
  const scratch = new THREE.Vector3();
  const trimBox = new THREE.Box3();
  let onAnvil = false;
  const axis = new THREE.Vector3();
  /** How far the bar was raised above the solver's rest so a finished piece sits on its wooden grip (m). */
  let anvilLift = 0;
  /** The mesh is drawn turned end for end (the tongs hold the tip): set by `place`, cleared by `mount`. */
  let flipped = false;
  const inspectTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), .14);
  const changed = () => {
    draw();
    view.markGeometryChanged();
  };
  // M6: every face shows its own finish, and drilled holes go through.
  const showSurface = () => {
    view.setFinish(store.piece().surface.finish);
    view.setHoles(drawnHoles(store.piece()));
  };
  showSurface();
  store.subscribe((change) => {
    if (change === 'shape' || change === 'surface' || change === 'holes' || change === 'replaced') showSurface();
    if (change === 'shape' || (change === 'holes' && store.piece().eyes)) changed();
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

  /** Vertical extent of a station as drawn at `rollRad`, and the lateral position of its top. */
  const extent = (station: number, rollRad: number, scale = 1) => {
    const shape = shapeOf();
    const f = store.piece().grip.end === 'tip' ? -1 : 1;
    const u = sectionCentre(shape, station, 0, scale);
    const v = sectionCentre(shape, station, 1, scale);
    const cos = Math.cos(rollRad);
    const sin = Math.sin(rollRad);
    let min = Infinity;
    let max = -Infinity;
    let lateral = 0;
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (station * BILLET.radial + j) * 2;
      const pu = shape.section[k]! * scale + u, pv = shape.section[k + 1]! * scale + v;
      const y = pv * cos - f * pu * sin;
      min = Math.min(min, y);
      if (y > max) {
        max = y;
        lateral = pv * sin + f * pu * cos;
      }
    }
    return { min, max, lateral };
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

  /** Metres along `root`'s x of a point `atM` from the tang. */
  const alongRoot = (atM: number) => roll.position.x + (flipped ? forge.lengthM(shapeOf()) - atM : atM);

  return {
    stationAt,
    extent,
    mesh: view.mesh,
    previewCut: view.previewCut,
    /** World point on top of the bar `atM` from the tang, where a blow lands. */
    surfacePoint(atM: number, rollRad: number, target: THREE.Vector3): THREE.Vector3 {
      const shape = shapeOf();
      root.updateMatrixWorld();
      if (isBent(shape)) {
        // Where the bend has taken it: the solver's own geometry, with the held end at the origin.
        const top = pointOnBar(shape, store.piece().grip, LEVEL, rollRad, 0, atM, 0) ?? { x: 0, y: 0, z: 0 };
        return root.localToWorld(target.set(top.x + roll.position.x, top.y, top.z));
      }
      const { max, lateral } = extent(stationAt(atM), rollRad, sectionScale(shape, forge.lengthM(shape) - atM));
      return root.localToWorld(target.set(alongRoot(atM), max, lateral));
    },

    place(location: PieceLocation, camera: THREE.PerspectiveCamera, rollRad: number,
      completed = false, inspectRoll: number | null = null, decorativeGrip = true, hold: Hold = {}) {
      const piece = store.piece();
      const shape = piece.shape;
      const length = forge.lengthM(shape);
      const tip = piece.grip.end === 'tip';
      if (onAnvil && location !== 'anvil') world.reflectBar(0, 0, 0);
      onAnvil = location === 'anvil';
      const display = completed && (location === 'held' || location === 'rack' || onAnvil);
      world.patternTrim.visible = display && decorativeGrip;
      // Leave the work visible even when the player has trimmed the bar short.
      if (world.patternTrim.visible) world.patternTrim.scale.x = Math.min(1, length / STOCK.lengthM);
      anvilLift = 0;
      roll.rotation.set(inspectRoll ?? (display && !onAnvil ? (location === 'rack' ? 0 : -1.02) : rollRad), 0, 0);
      world.tongs.visible = !display && location !== 'rack' && inspectRoll === null;
      // The tongs bite `fromEndM` up the bar. Off the anvil they stay where the hand is, so the bar moves back.
      world.tongs.position.set(piece.grip.fromEndM, 0, 0);
      const keepTongs = location === 'held' || location === 'hearth' || location === 'tub' || location === 'oil';
      roll.position.set(keepTongs && inspectRoll === null ? -piece.grip.fromEndM : 0, 0, 0);
      bar.position.set(tip ? length : 0, 0, 0);
      bar.rotation.set(0, tip ? Math.PI : 0, 0);
      if (tip && isBent(shape)) straightenAt(bar, shape, length);
      flipped = tip;
      root.scale.setScalar(1);
      if (location === 'held') {
        camera.updateMatrixWorld();
        if (inspectRoll !== null) {
          // Centre the real mesh in a close camera-space preview. Fit even
          // narrow screens without moving the player or changing the stock.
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
      if (location === 'anvil') {
        const anvil = hold.anvil ?? { pose: ANVIL_HOME, heldY: solveContact(shape, piece.grip, ANVIL_HOME, roll.rotation.x, world.anvil).heldY };
        poseBarParts({ root, roll, bar }, anvilOrigin, world.billetAnchors.anvil.quaternion, anvil, roll.rotation.x, tip, length);
        if (tip && isBent(shape)) straightenAt(bar, shape, length);
        if (world.patternTrim.visible) {
          // A finished piece rests on its wooden grip where that sits lower than the metal.
          root.updateMatrixWorld(true);
          anvilLift = Math.max(0, anvilOrigin.y - trimBox.setFromObject(world.patternTrim).min.y);
          root.position.y += anvilLift;
        }
        return;
      }
      const anchor = world.billetAnchors[location];
      root.position.copy(anchor.position);
      if (world.patternTrim.visible && location === 'rack') root.position.y += .008;
      root.quaternion.copy(anchor.quaternion);
      const rest = restingSpan(location, piece.grip, length);
      if (rest) {
        // Rest the lowest part of the bar that lies over the plate on it. (The decorative grip never shows here.)
        let lowest = 0;
        for (let i = stationAt(rest.fromM); i <= stationAt(rest.toM); i++) {
          lowest = Math.min(lowest, isBent(shape) ? pointOnBar(shape, piece.grip, LEVEL, rollRad, 0, midOf(shape, i), 0, -1)?.y ?? 0 : extent(i, rollRad).min);
        }
        root.position.y -= lowest;
      }
      if (location === 'hearth' && hold.hearthDrawM) {
        // Drawn back out of the fire along the bar.
        root.position.add(scratch.set(-hold.hearthDrawM, 0, 0).applyQuaternion(anchor.quaternion));
      }
      if (location === 'plate') {
        // docs/18 Q3: a long bar slides back along the plate so its last 30 cm lie on it, as it does in the oil.
        const back = plateContactM(length).fromM - PLATE_CONTACT_M.fromM;
        if (back > 0) root.position.addScaledVector(axis.set(1, 0, 0).applyQuaternion(anchor.quaternion), -back);
      }
      if (location === 'oil') {
        // A drawn-out bar slides back up its own axis so only its last OIL_REACH_M goes under: the tip stays off the pot floor.
        // The tongs stay at the rim, so the part behind their bite never goes under either (`placementFor`).
        const back = Math.max(0, length - piece.grip.fromEndM - OIL_ENTRY_M - OIL_REACH_M);
        root.position.addScaledVector(axis.set(1, 0, 0).applyQuaternion(anchor.quaternion), -back);
      }
      if ((location === 'tub' || location === 'oil') && hold.quenchLiftM) {
        // docs/18 Q1: a shallow dip: the bar held up its own axis, so only the depth the hand chose goes under.
        root.position.addScaledVector(axis.set(1, 0, 0).applyQuaternion(anchor.quaternion), -hold.quenchLiftM);
      }
    },

    /**
     * M6: set the bar in the vise or at the grindstone. `position` and `quaternion` are the pose of the tang end
     * (billet local frame before the roll), worked out by the station; no tongs, no decorative grip.
     */
    mount(position: THREE.Vector3, quaternion: THREE.Quaternion, rollRad: number, workM = 0) {
      if (onAnvil) world.reflectBar(0, 0, 0);
      onAnvil = false;
      world.patternTrim.visible = false;
      world.tongs.visible = false;
      anvilLift = 0;
      // The station poses the tang end, whatever the tongs last held: undo the hand's bite offset and the end-for-end
      // turn that `place` gives a bar held by the tip (M1).
      roll.position.set(0, 0, 0);
      roll.rotation.set(rollRad, 0, 0);
      bar.position.set(0, 0, 0);
      bar.rotation.set(0, 0, 0);
      // A bent bar is held so that the part under the tool lies as a straight one would.
      if (isBent(shapeOf())) straightenAt(bar, shapeOf(), workM);
      flipped = false;
      root.scale.setScalar(1);
      root.position.copy(position);
      root.quaternion.copy(quaternion);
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
      const centre = flux > 0 ? moment / flux : 0;
      if (onAnvil) {
        // A uniformly glowing segment of half-length L has variance L²/3.
        const variance = flux > 0 ? secondMoment / flux - centre * centre : 0;
        const halfLength = Math.sqrt(3 * Math.max(0, variance));
        root.updateMatrixWorld();
        const glowX = root.localToWorld(scratch.set(alongRoot(centre), 0, 0)).x;
        world.reflectBar(glowX - world.billetAnchors.anvil.position.x, halfLength * .85, Math.min(1.45, flux / Math.max(.04, halfLength)));
      }
      spill.intensity = Math.min(.16, flux * (onAnvil ? .18 : .42));
      if (flux > 0) {
        spill.position.set(alongRoot(centre), .035, 0);
        spill.color.setRGB(1, .035 + .18 * temperature / flux, .028 * temperature / flux);
      }
      view.setHeat(snapshot.surfaceK, snapshot.scale01, drawnDamage(snapshot.crack, snapshot.burn, damage));
      view.setTemper(snapshot.oxide01);
    },

    /**
     * On the anvil, how far above the contact solver's rest the bar is drawn (m): a finished piece rests on its
     * wooden grip where that hangs lower than the metal. Everything placed on the drawn bar (the hammer, the chalk
     * ticks, dev probes) adds it to the solver's `heldY`; 0 elsewhere and without the grip.
     */
    anvilLiftM: () => anvilLift,

    /**
     * Dev tooling (M1 exit check): the lowest point of each station in the drawn mesh, in the anvil frame. It reads
     * the real vertex buffer through the real world matrix, so it shows what is on screen.
     */
    probeLowest(): { x: number[]; y: number[]; z: number[] } {
      root.updateMatrixWorld(true);
      const n = BILLET.stations;
      const out = { x: new Array<number>(n).fill(NaN), y: new Array<number>(n).fill(Infinity), z: new Array<number>(n).fill(NaN) };
      const p = buffers.positions;
      for (let k = 0; k < buffers.vertexStation.length; k++) {
        const i = buffers.vertexStation[k]!;
        scratch.set(p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!).applyMatrix4(view.mesh.matrixWorld).sub(anvilOrigin);
        if (scratch.y < out.y[i]!) {
          out.y[i] = scratch.y;
          out.x[i] = scratch.x;
          out.z[i] = scratch.z;
        }
      }
      return out;
    },
  };
}
