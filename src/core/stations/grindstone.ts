/** Grindstone controller (M6): treadle and pressure into intents, grinds from forge, friction heat to the worker. */
import * as THREE from 'three';
import { BILLET } from '../../contracts/constants';
import type { BenchSound } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import type { SmithyWorld } from '../../contracts/world';
import { forge } from '../../forge';
import { stationsIn, supportOf, toolNormal } from '../../forge/bench';
import { GRIND, grindRoll, idleGrind, isWet, newGrind, releaseGrind, stepGrind, type GrindIntents, type GrindState } from '../../game/stations/grindstone';
import type { createBilletRig } from '../billetRig';
import type { Input } from '../input';
import { benchReadout, contactText, createNotchCounter, createReadoutMemory, degrees, edgeAt, edgeText, finishName, hardestIn, passEffects, type BarPose } from './bench';
import type { StationController, StationFrame } from './station';

export interface GrindDeps {
  world: SmithyWorld;
  billet: ReturnType<typeof createBilletRig>;
  sound(state: BenchSound | null): void;
}

const IDLE = { effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: true, watchHearth: false } };
const N = BILLET.stations;
const R = BILLET.radial;
const WHEEL_RADIUS_M = 0.3;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** Friction heat over the stations under the band, in proportion to how much of each slab the wheel covers. */
export function heatPerStation(shape: Parameters<typeof stationsIn>[0], fromM: number, toM: number, joules: number): Float32Array {
  const heatJ = new Float32Array(N);
  const band = stationsIn(shape, fromM, toM);
  const total = band.reduce((sum, b) => sum + b.overlapM, 0);
  if (total > 0) for (const { station, overlapM } of band) heatJ[station] = (joules * overlapM) / total;
  return heatJ;
}

/** The grindstone's controller, plus the wheel's life while the smith is elsewhere. */
export interface GrindstoneController extends StationController {
  /**
   * One frame of play while another station has the input: the wheel runs down and throws water, on screen too.
   * The engine calls it only while the game runs, so a paused game does not count as time away.
   */
  idle(dtS: number): void;
}

export function createGrindstone({ world, billet, sound }: GrindDeps): GrindstoneController {
  let state: GrindState = newGrind(0.3);
  let wheelRad = 0;
  let shownRoll = 0;
  let shownTilt = 0;
  let lift = 0.01;
  let heatSentJ = 0;
  const shown = createReadoutMemory();
  const notches = createNotchCounter();
  const bar: BarPose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), rollRad: 0 };
  const tiltQ = new THREE.Quaternion();
  const axis = new THREE.Vector3(), normal = new THREE.Vector3();

  const settle = () => {
    state = releaseGrind(state);
    notches.reset();
    sound(null);
  };

  const intents = (input: Input): GrindIntents => ({
    take: input.pressed('KeyE'),
    pedal: input.held('Space'),
    press: input.leftHeld(),
    fine: input.held('ShiftLeft') || input.held('ShiftRight'),
    // Facing the wheel, the bar's tip is to the smith's left: mouse right moves the contact toward the tang, which is
    // to the right on screen and on the mirrored strip (`hud`).
    alongPx: -input.look().dx,
    tilt: notches.take(input.wheelDelta()),
    turn: input.pressed('KeyX') ? 2 : input.pressed('KeyQ') ? 1 : 0,
    fill: input.pressed('KeyT'),
  });

  return {
    id: 'grindstone',
    enter(frame: StationFrame) {
      state = { ...state, aimM: Math.min(state.aimM, forge.lengthM(frame.piece.shape)) };
      notches.reset();
      shownRoll = grindRoll(state);
      shownTilt = state.tiltRad;
    },
    exit: settle,
    release: settle,
    idle(dtS) {
      if (state.treadle.speed01 === 0 && state.treadle.pedal01 === 0) return;
      state = idleGrind(state, dtS);
      wheelRad += (state.treadle.speed01 * GRIND.rimMPerS / WHEEL_RADIUS_M) * dtS;
      world.bench.setGrindstone({ angleRad: wheelRad, pedal01: 0, water01: state.water01 });
    },
    step(frame) {
      if (!frame.active) {
        sound(null);
        return IDLE;
      }
      const { piece, snapshot } = frame;
      const out = stepGrind(state, intents(frame.input), {
        dtS: frame.dtS,
        lengthM: forge.lengthM(piece.shape),
        hasSnapshot: snapshot !== null,
        hardnessHRC: hardestIn(piece, snapshot, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM),
      });
      state = out.state;
      const effects: StationEffect[] = [...out.effects];
      if (out.heat) {
        heatSentJ += out.heat.joules;
        effects.unshift({ type: 'friction', heatJ: heatPerStation(piece.shape, out.heat.fromM, out.heat.toM, out.heat.joules) });
      }
      if (out.work) {
        const pass = passEffects(piece, out.work);
        if (pass.effects.length === 0 && pass.limited) {
          effects.push({ type: 'remark', text: 'The edge is as fine as the wheel can make it.', key: 'limit', everyS: 8 });
        }
        effects.unshift(...pass.effects);
      }
      wheelRad += (state.treadle.speed01 * GRIND.rimMPerS / WHEEL_RADIUS_M) * frame.dtS;
      sound(out.sound);
      return { effects, pumping: false, walkSpeed: 0, camera: out.camera };
    },
    pose(frame) {
      const { piece } = frame;
      const anchor = world.billetAnchors.grindstone;
      const ease = 1 - Math.exp(-frame.dtS * 18);
      shownRoll += (grindRoll(state) - shownRoll) * ease;
      shownTilt += (state.tiltRad - shownTilt) * ease;
      lift += ((state.pressing ? 0 : 0.012) - lift) * ease;
      // Turn the bar about its length so the face being ground lies on the rim.
      bar.rollRad = shownRoll;
      bar.quaternion.copy(anchor.quaternion).multiply(tiltQ.setFromAxisAngle(X_AXIS, Math.PI - shownTilt));
      const [nu, nv] = toolNormal(shownRoll, shownTilt);
      let high = 0;
      const band = stationsIn(piece.shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM);
      if (band.length) high = Math.max(...band.map(({ station }) => supportOf(piece.shape, station, nu, nv)));
      axis.copy(X_AXIS).applyQuaternion(anchor.quaternion);
      normal.set(0, 1, 0).applyQuaternion(anchor.quaternion);
      bar.position.copy(anchor.position).addScaledVector(axis, -state.aimM).addScaledVector(normal, high + lift);
      billet.mount(bar.position, bar.quaternion, bar.rollRad);
      world.bench.holdTool(null);
      world.bench.setGrindstone({ angleRad: wheelRad, pedal01: state.treadle.pedal01, water01: state.water01 });
      return 'grindstone';
    },
    hud(frame) {
      const { active, piece } = frame;
      if (!active) return { prompt: null, reticle: 'hidden', charge01: null, anvil: null };
      const prompt = 'Space treadle   ·   LMB press   ·   Shift bear down   ·   Mouse ↔ along   ·   Wheel tilt   ·   Q turn   ·   '
        + `T ${isWet(state) ? 'top up' : 'fill'} trough   ·   E take`;
      // The strip stays up while the worker answers a grind's cut; grinding itself waits for the live snapshot.
      const snapshot = shown.read(frame.snapshot, frame.timeS);
      if (!snapshot) return { prompt, reticle: 'hidden', charge01: null, anvil: null };
      const i = billet.stationAt(state.aimM);
      const edge = edgeText(edgeAt(piece, i, { rollRad: grindRoll(state), tiltRad: state.tiltRad }));
      const face = finishName(Math.max(...piece.surface.finish.subarray(i * R, (i + 1) * R)));
      return {
        prompt,
        reticle: 'hidden',
        charge01: null,
        anvil: benchReadout(piece, billet, snapshot, {
          name: `Grindstone   /   ${isWet(state) ? 'wet' : 'dry'}   ·   tilt ${degrees(state.tiltRad)}`,
          stats: `wheel ${Math.round(Math.min(1, state.treadle.speed01) * 100)}%   ·   ${contactText(state.aimM, forge.lengthM(piece.shape))}`
            + `   ·   ${edge}   ·   ${face}   ·   ${Math.round(snapshot.surfaceK[i]! - 273.15)}°C`,
          aimM: state.aimM, rollRad: shownRoll, power: Math.min(1, state.treadle.speed01),
          // The grind camera looks along -X with the bar's tip toward +Z, on its left (world/bench.ts): tip left here too.
          mirror: true,
        }),
      };
    },
    reset(piece) {
      // A new piece; the wheel keeps turning and the trough keeps its water.
      state = { ...newGrind(forge.lengthM(piece.shape)), water01: state.water01, treadle: state.treadle };
      heatSentJ = 0;
      shown.drop();
      // The prop shows the trough as the rule has it, even before the smith first comes to the wheel.
      world.bench.setGrindstone({ angleRad: wheelRad, pedal01: 0, water01: state.water01 });
    },
    debugState: () => ({
      grindAimM: state.aimM, wheel01: state.treadle.speed01, trough01: state.water01, pressing: state.pressing,
      wet: isWet(state), grindTiltRad: state.tiltRad, frictionJ: heatSentJ,
    }),
  };
}
