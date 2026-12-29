/** Grindstone controller (M6): treadle and pressure into intents, grinds from forge, friction heat to the worker. */
import * as THREE from 'three';
import { BILLET } from '../../contracts/constants';
import type { BenchSound } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import type { SmithyWorld } from '../../contracts/world';
import { forge } from '../../forge';
import { stationAt, stationsIn, toolNormal } from '../../forge/bench';
import { grindstoneHints } from '../../game/lessons';
import { GRIND, grindRoll, idleGrind, isWet, newGrind, releaseGrind, stepGrind, type GrindIntents, type GrindState } from '../../game/stations/grindstone';
import type { createBilletRig } from '../billetRig';
import type { Input } from '../input';
import { createNotchCounter } from '../wheel';
import {
  benchReadout, biteOf, biteWords, contactText, createReadoutMemory, degrees, edgeAt, edgeText, finishName, hardestIn,
  highSpotText, passEffects, turnedOver, turnedOverRemark, type BarPose, type Bite,
} from './bench';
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
/**
 * The stats line names the high spot the wheel rides once the aim is this far below it (m), about two or three
 * passes' depth, even when the last pass touched the aim: a forged bar is never flat to a few hundredths.
 */
const HIGH_SPOT_SHOW_M = 0.0001;
/** Beyond this gap (m), about ten seconds of light grinding on hardened steel, the 'high' remark points to Shift. */
const BEAR_DOWN_GAP_M = 0.0005;
/** The 'high' remark waits until the aim has stayed on one station this long (s): along a sweep it would change with every pass. */
const HIGH_REST_S = 0.6;

/** Said when a pass lands beside the aim without touching it (G1, G2). */
export function highSpotRemark(bite: Bite): string {
  const { where, gap } = biteWords(bite);
  return `The wheel is grinding a high spot ${where}; the aim, ${gap} lower, is not touched yet.`
    + (bite.gapM > BEAR_DOWN_GAP_M ? ' Shift bears down to take it faster, and hotter.' : '');
}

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
  /** The last pass that landed: at which aim station and tool normal, and whether it missed the aim. */
  let lastPass: { station: number; nu: number; nv: number; missedAim: boolean } | null = null;
  /** The station the wheel has pressed on without the aim leaving it, for how long (s), and whether its high spot was named. */
  let rest = { station: -1, s: 0, said: false };
  /** Quarter turns of the piece when the wheel last worked it: half a turn on, the other edge meets the wheel. */
  let workedTurns = 0;
  const shown = createReadoutMemory();
  const notches = createNotchCounter();
  const bar: BarPose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), rollRad: 0 };
  const tiltQ = new THREE.Quaternion();
  const axis = new THREE.Vector3(), normal = new THREE.Vector3();
  const sparkAt = new THREE.Vector3(), sparkDir = new THREE.Vector3();

  const settle = () => {
    state = releaseGrind(state);
    notches.reset();
    sound(null);
  };

  /**
   * G4: sparks off the rim where the wheel bites (the band's high point, along the axle from the aim), streaming the
   * way the rim runs there: the axle's direction crossed with the rim's outward normal, the rim anchor's local +Z.
   */
  const throwSparks = (piece: StationFrame['piece'], count: number) => {
    const anchor = world.billetAnchors.grindstone;
    const [nu, nv] = toolNormal(grindRoll(state), state.tiltRad);
    const bite = biteOf(piece.shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM, nu, nv, state.aimM);
    axis.copy(X_AXIS).applyQuaternion(anchor.quaternion);
    sparkAt.copy(anchor.position).addScaledVector(axis, bite?.alongM ?? 0);
    sparkDir.set(0, 0, 1).applyQuaternion(anchor.quaternion);
    world.burstSparks(sparkAt, count, GRIND.sparkK, sparkDir);
  };

  const intents = (input: Input): GrindIntents => ({
    take: input.pressed('KeyE'),
    // A tap shorter than a frame still treads: at a low frame rate a quick rhythm was lost (G1).
    pedal: input.down('Space'),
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
      workedTurns = state.turns;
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
      const turnsBefore = state.turns;
      state = out.state;
      const effects: StationEffect[] = [...out.effects];
      if (state.turns !== turnsBefore && turnedOver(piece, stationAt(piece.shape, state.aimM), workedTurns, state.turns, state.tiltRad)) {
        effects.push({ type: 'remark', text: turnedOverRemark('wheel') });
        workedTurns = state.turns;
      }
      if (out.heat) {
        heatSentJ += out.heat.joules;
        effects.unshift({ type: 'friction', heatJ: heatPerStation(piece.shape, out.heat.fromM, out.heat.toM, out.heat.joules) });
      }
      if (out.sparks > 0) throwSparks(piece, out.sparks);
      const at = state.pressing ? stationAt(piece.shape, state.aimM) : -1;
      rest = at === rest.station ? { ...rest, s: rest.s + frame.dtS } : { station: at, s: 0, said: false };
      if (out.work) {
        const pass = passEffects(piece, out.work);
        if (pass.effects.length === 0 && pass.limited) {
          effects.push({ type: 'remark', text: 'The edge is as fine as the wheel can make it.', key: 'limit', everyS: 8 });
        }
        // The wheel rides the band's high point: a pass that lands beside the aim says where it went. An aim at the
        // wheel's limit already says 'limit', and props the wheel up itself.
        const aim = stationAt(piece.shape, state.aimM);
        const [nu, nv] = toolNormal(out.work.rollRad, out.work.tiltRad);
        const missedAim = pass.touched.length > 0 && !pass.touched.includes(aim) && !pass.limitedAt.includes(aim);
        lastPass = { station: aim, nu, nv, missedAim };
        workedTurns = state.turns;
        const resting = missedAim && rest.s >= HIGH_REST_S && !rest.said;
        const bite = resting ? biteOf(piece.shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM, nu, nv, state.aimM) : null;
        if (bite && bite.station !== aim) {
          effects.push({ type: 'remark', text: highSpotRemark(bite), key: 'high', everyS: 12 });
          rest.said = true;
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
      const high = biteOf(piece.shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM, nu, nv)?.highM ?? 0;
      axis.copy(X_AXIS).applyQuaternion(anchor.quaternion);
      normal.set(0, 1, 0).applyQuaternion(anchor.quaternion);
      bar.position.copy(anchor.position).addScaledVector(axis, -state.aimM).addScaledVector(normal, high + lift);
      billet.mount(bar.position, bar.quaternion, bar.rollRad, state.aimM);
      world.bench.holdTool(null);
      world.bench.setGrindstone({ angleRad: wheelRad, pedal01: state.treadle.pedal01, water01: state.water01 });
      return 'grindstone';
    },
    hud(frame) {
      const { active, piece } = frame;
      if (!active) return { prompt: null, reticle: 'hidden', charge01: null, anvil: null };
      const prompt = grindstoneHints(isWet(state));
      // The strip stays up while the worker answers a grind's cut; grinding itself waits for the live snapshot.
      const snapshot = shown.read(frame.snapshot, frame.timeS);
      if (!snapshot) return { prompt, reticle: 'hidden', charge01: null, anvil: null };
      const i = billet.stationAt(state.aimM);
      const edge = edgeText(edgeAt(piece, i, { rollRad: grindRoll(state), tiltRad: state.tiltRad }), 'wheel');
      const face = finishName(Math.max(...piece.surface.finish.subarray(i * R, (i + 1) * R)));
      // Where the wheel bears, when that is not the aim: after a pass that missed the aim, or with a clear gap.
      const [nu, nv] = toolNormal(grindRoll(state), state.tiltRad);
      const bite = biteOf(piece.shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM, nu, nv, state.aimM);
      const missed = lastPass !== null && lastPass.missedAim && lastPass.station === i
        && Math.abs(lastPass.nu - nu) < 1e-9 && Math.abs(lastPass.nv - nv) < 1e-9;
      const high = bite && bite.station !== i && (missed || bite.gapM > HIGH_SPOT_SHOW_M) ? `   ·   ${highSpotText('wheel', bite)}` : '';
      return {
        prompt,
        reticle: 'hidden',
        charge01: null,
        anvil: benchReadout(piece, billet, snapshot, {
          name: `Grindstone   /   ${isWet(state) ? 'wet' : 'dry'}   ·   tilt ${degrees(state.tiltRad)}`,
          stats: `wheel ${Math.round(Math.min(1, state.treadle.speed01) * 100)}%   ·   ${contactText(state.aimM, forge.lengthM(piece.shape))}`
            + `   ·   ${edge}${high}   ·   ${face}   ·   ${Math.round(snapshot.surfaceK[i]! - 273.15)}°C`,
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
      lastPass = null;
      workedTurns = state.turns;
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
