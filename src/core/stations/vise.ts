/** Vise controller (M6): input into intents, tool passes from forge, the bar in the jaws and the tool in hand. */
import * as THREE from 'three';
import { BILLET } from '../../contracts/constants';
import type { BenchSound } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import type { BenchTool, SmithyWorld } from '../../contracts/world';
import { MAX_HOLES, type Hole, type Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { extentAlong, sever, stationAt, toolNormal } from '../../forge/bench';
import { DRILL_BITS_M, holeAtM, holeBlocked, isThrough, locate, normalAngle } from '../../game/holes';
import { bandOf, newVise, releaseVise, rollOf, stepVise, TOOLS, type ViseIntents, type ViseState, type ViseTool, type ViseWork } from '../../game/stations/vise';
import type { createBilletRig } from '../billetRig';
import type { Input } from '../input';
import { benchReadout, degrees, edgeAt, finishName, hardestIn, passEffects, toolPose, type BarPose } from './bench';
import type { StationController, StationFrame } from './station';

export interface ViseDeps {
  world: SmithyWorld;
  billet: ReturnType<typeof createBilletRig>;
  /** The tool sound this frame (null: silence). */
  sound(state: BenchSound | null): void;
}

const IDLE = { effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: true, watchHearth: false } };
const PROP_TOOL: Record<ViseTool, BenchTool> = {
  saw: 'saw', file: 'file', drawFile: 'file', drill: 'drill', coarseStone: 'coarseStone', fineStone: 'fineStone', strop: 'strop',
};
const X_AXIS = new THREE.Vector3(1, 0, 0);

export function createVise({ world, billet, sound }: ViseDeps): StationController {
  let state: ViseState = newVise(0.3);
  let shownRoll = 0;
  let lastRemoved = 0;
  const bar: BarPose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), rollRad: 0 };

  const settle = () => {
    state = releaseVise(state);
    sound(null);
    world.bench.holdTool(null);
    world.bench.setVise(0);
  };

  const intents = (input: Input): ViseIntents => ({
    take: input.pressed('KeyE'),
    digit: input.pressed('Digit1') ? 1 : input.pressed('Digit2') ? 2 : input.pressed('Digit3') ? 3 : input.pressed('Digit4') ? 4 : null,
    slide: (Number(input.held('KeyD')) - Number(input.held('KeyA'))) as -1 | 0 | 1,
    turn: input.pressed('KeyX') ? 2 : input.pressed('KeyQ') ? 1 : 0,
    tilt: input.wheel(),
    fine: input.held('ShiftLeft') || input.held('ShiftRight'),
    // The bar runs to the smith's right in the vise: mouse right moves the tool toward the tip.
    alongPx: input.look().dx,
    held: input.leftHeld(),
  });

  /** The hole the drill is in at the work point, if any. */
  const holeAt = (piece: Readonly<Workpiece>, atM: number, axisRad: number): number => (piece.holes ?? []).findIndex((hole) =>
    Math.abs(holeAtM(piece.shape, hole) - atM) < hole.diameterM / 2 && Math.abs(normalAngle(hole.axisRad - axisRad + Math.PI) - Math.PI) < 0.05);

  const drillAxis = (s: ViseState) => {
    const [nu, nv] = toolNormal(rollOf(s), 0);
    return normalAngle(Math.atan2(-nv, -nu));
  };

  const drillBlocked = (piece: Readonly<Workpiece>, s: ViseState): string | null => {
    if (s.tool !== 'drill') return null;
    const axisRad = drillAxis(s);
    const existing = holeAt(piece, s.aimM, axisRad);
    if (existing >= 0) return isThrough(piece.shape, piece.holes![existing]!) ? 'That hole is through.' : null;
    if ((piece.holes?.length ?? 0) >= MAX_HOLES) return `No room for more than ${MAX_HOLES} holes.`;
    const { station, along01 } = locate(piece.shape, s.aimM);
    return holeBlocked(piece.shape, { station, along01, axisRad, acrossM: 0, diameterM: DRILL_BITS_M[s.bit]!, depthM: 0 });
  };

  const apply = (frame: StationFrame, work: ViseWork): StationEffect[] => {
    const { piece } = frame;
    if (work.kind === 'abrade') {
      const out = passEffects(piece, work);
      lastRemoved = out.removedM3;
      if (out.effects.length === 0 && out.limited) {
        return [{ type: 'remark', text: 'The edge is as fine as this tool can make it.', key: 'limit', everyS: 6 }];
      }
      return out.effects;
    }
    if (work.kind === 'sever') {
      const out = sever(piece.shape, work.atM, work.keep);
      if ('blocked' in out) return [{ type: 'remark', text: out.blocked }];
      lastRemoved = out.removedM3;
      // The jaws keep their grip on the same metal: a kept tip side starts at the cut.
      if (work.keep === 'tip') state = { ...state, clampM: Math.max(0.02, state.clampM - work.atM), aimM: 0 };
      state = { ...state, aimM: Math.min(state.aimM, out.keptM) };
      return [
        { type: 'remove', shape: out.shape, source: out.source },
        { type: 'remark', text: `Sawn through · ${(out.keptM * 100).toFixed(1)} cm kept.` },
      ];
    }
    // Drill: deepen the hole the bit is in, or start one.
    const axisRad = drillAxis(state);
    const holes: Hole[] = (piece.holes ?? []).map((hole) => ({ ...hole }));
    const at = holeAt(piece, work.atM, axisRad);
    if (at >= 0) {
      const hole = holes[at]!;
      const through = extentAlong(piece.shape, hole.station, Math.cos(axisRad), Math.sin(axisRad));
      hole.depthM = Math.min(through, hole.depthM + work.depthM);
      const effects: StationEffect[] = [{ type: 'holes', holes }];
      if (hole.depthM >= through) effects.push({ type: 'remark', text: `The bit breaks through · ${hole.diameterM * 1000} mm hole.` });
      return effects;
    }
    const { station, along01 } = locate(piece.shape, work.atM);
    holes.push({ station, along01, axisRad, acrossM: 0, diameterM: work.diameterM, depthM: work.depthM });
    return [{ type: 'holes', holes }];
  };

  return {
    id: 'vise',
    enter(frame) {
      state = { ...state, aimM: Math.min(state.aimM, forge.lengthM(frame.piece.shape)) };
      shownRoll = rollOf(state);
    },
    exit: settle,
    release: settle,
    step(frame) {
      if (!frame.active) {
        sound(null);
        return IDLE;
      }
      const { piece, snapshot } = frame;
      const lengthM = forge.lengthM(piece.shape);
      const band = bandOf(state);
      const [nu, nv] = toolNormal(rollOf(state), 0);
      const kerfAt = state.kerf?.atM ?? state.aimM;
      const out = stepVise(state, intents(frame.input), {
        dtS: frame.dtS,
        lengthM,
        hasSnapshot: snapshot !== null,
        hardnessHRC: hardestIn(piece, snapshot, band.fromM, band.toM),
        throughM: extentAlong(piece.shape, stationAt(piece.shape, kerfAt), nu, nv),
        drillBlocked: drillBlocked(piece, state),
      });
      state = out.state;
      const effects: StationEffect[] = [...out.effects];
      if (out.work) effects.unshift(...apply(frame, out.work));
      sound(out.sound);
      return { effects, pumping: false, walkSpeed: 0, camera: out.camera };
    },
    pose(frame) {
      const anchor = world.billetAnchors.vise;
      shownRoll += (rollOf(state) - shownRoll) * (1 - Math.exp(-frame.dtS * 18));
      bar.rollRad = shownRoll;
      bar.quaternion.copy(anchor.quaternion);
      bar.position.copy(anchor.position).addScaledVector(X_AXIS.clone().applyQuaternion(anchor.quaternion), -state.clampM);
      billet.mount(bar.position, bar.quaternion, bar.rollRad);
      world.bench.setVise(state.open01);

      const spec = TOOLS[state.tool];
      const tilt = state.tool === 'saw' || state.tool === 'drill' ? 0 : state.tiltRad;
      const [nu, nv] = toolNormal(shownRoll, tilt);
      const travel = state.tool === 'drill' ? 0 : (state.stroke.travel01 - 0.5) * spec.strokeM;
      const sinkM = state.tool === 'saw' ? (state.kerf?.depthM ?? 0)
        : state.tool === 'drill' ? (frame.piece.holes?.[holeAt(frame.piece, state.aimM, drillAxis(state))]?.depthM ?? 0) : 0;
      const pose = toolPose(bar, frame.piece, bandOf(state), nu, nv, {
        along: state.tool === 'drawFile', travel, sinkM, spinRad: state.tool === 'drill' ? state.stroke.travel01 * Math.PI * 2 : 0,
      });
      world.bench.holdTool(PROP_TOOL[state.tool], pose);
      return 'vise';
    },
    hud(frame) {
      const { active, snapshot, piece } = frame;
      if (!active) return { prompt: null, reticle: 'hidden', charge01: null, anvil: null };
      const prompt = 'LMB stroke   ·   Shift bear down   ·   Mouse ↔ along   ·   Wheel tilt   ·   A/D slide   ·   Q turn   ·   '
        + '1 saw   2 file   3 drill   4 stones   ·   E take';
      if (!snapshot) return { prompt, reticle: 'hidden', charge01: null, anvil: null };
      const i = billet.stationAt(state.aimM);
      const edge = edgeAt(piece, i);
      const hrc = hardestIn(piece, snapshot, bandOf(state).fromM, bandOf(state).toM);
      const work = state.tool === 'saw' ? `cut ${((state.kerf?.depthM ?? 0) * 1000).toFixed(1)} mm`
        : state.tool === 'drill' ? `${(piece.holes?.length ?? 0)} holes`
          : `edge ${(edge.widthM * 1000).toFixed(2)} mm ${edge.grade}`;
      const face = finishName(Math.max(...piece.surface.finish.subarray(i * BILLET.radial, (i + 1) * BILLET.radial)));
      return {
        prompt,
        reticle: 'hidden',
        charge01: null,
        anvil: benchReadout(piece, billet, snapshot, {
          name: `Vise   /   ${TOOLS[state.tool].name}   ·   tilt ${degrees(state.tiltRad)}`,
          stats: `${Math.round(hrc)} HRC   ·   ${work}   ·   ${face}   ·   ${Math.round(snapshot.surfaceK[i]! - 273.15)}°C`,
          aimM: state.aimM, rollRad: shownRoll, power: state.stroke.travel01,
        }),
      };
    },
    reset(piece) {
      state = newVise(forge.lengthM(piece.shape));
      shownRoll = 0;
      lastRemoved = 0;
    },
    debugState: () => ({
      viseTool: state.tool, clampM: state.clampM, viseAimM: state.aimM, viseTurns: state.turns, viseTiltRad: state.tiltRad,
      stroke: state.stroke.phase, kerfDepthM: state.kerf?.depthM ?? 0, lastRemovedM3: lastRemoved,
    }),
  };
}
