/** Vise controller (M6): input into intents, tool passes from forge, the bar in the jaws and the tool in hand. */
import * as THREE from 'three';
import { BILLET } from '../../contracts/constants';
import type { BenchSound } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import type { BenchTool, SmithyWorld } from '../../contracts/world';
import type { Hole, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { extentAlong, sever, stationAt, toolNormal } from '../../forge/bench';
import { DRILL_BITS_M, drillReadout, holeTip, isThrough, normalAngle, planDrill, throughDepthM } from '../../game/holes';
import { bandOf, fitVise, kerfAtM, newVise, releaseVise, rollOf, stepVise, TOOLS, type ViseIntents, type ViseState, type ViseTool, type ViseWork } from '../../game/stations/vise';
import type { createBilletRig } from '../billetRig';
import type { Input } from '../input';
import { createNotchCounter } from '../wheel';
import {
  benchReadout, createReadoutMemory, degrees, edgeAt, edgeText, finishName, hardestIn, hottestIn, passEffects, toolPose,
  turnedOver, turnedOverRemark, type BarPose,
} from './bench';
import type { StationController, StationFrame } from './station';

export interface ViseDeps {
  world: SmithyWorld;
  billet: ReturnType<typeof createBilletRig>;
  /** The tool sound this frame (null: silence). */
  sound(state: BenchSound | null): void;
  /** Base game: what the saw takes off is said as an `offcut`, because a Journey keeps it. */
  keepsEnds?: boolean;
}

const IDLE = { effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: true, watchHearth: false } };
const PROP_TOOL: Record<ViseTool, BenchTool> = {
  saw: 'saw', file: 'file', drawFile: 'file', drill: 'drill', coarseStone: 'coarseStone', fineStone: 'fineStone', strop: 'strop',
};
const X_AXIS = new THREE.Vector3(1, 0, 0);
const STONES: readonly ViseTool[] = ['coarseStone', 'fineStone', 'strop'];
/** What lies on the bar, in the edge words; the saw and the drill always work square, so they tilt nothing. */
const TOOL_NOUN: Partial<Record<ViseTool, string>> = {
  file: 'file', drawFile: 'file', coarseStone: 'stone', fineStone: 'stone', strop: 'strop',
};
/** The stones take a hundredth of a millimetre a stroke: said where they are in hand, before ten minutes go into a bevel. */
const STONE_HINT = 'Stones finish an edge: cut the bevel with the file (2) or at the wheel';

export function createVise({ world, billet, sound, keepsEnds = false }: ViseDeps): StationController {
  let state: ViseState = newVise(0.3);
  let shownRoll = 0;
  let lastRemoved = 0;
  /** Quarter turns of the piece when a tool last worked it: half a turn on, the other edge meets the tool. */
  let workedTurns = 0;
  const shown = createReadoutMemory();
  const notches = createNotchCounter();
  const bar: BarPose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), rollRad: 0 };

  const settle = () => {
    state = releaseVise(state);
    notches.reset();
    sound(null);
    world.bench.holdTool(null);
    world.bench.setVise(0);
  };

  const intents = (input: Input): ViseIntents => ({
    take: input.pressed('KeyE'),
    digit: input.pressed('Digit1') ? 1 : input.pressed('Digit2') ? 2 : input.pressed('Digit3') ? 3 : input.pressed('Digit4') ? 4 : null,
    slide: (Number(input.held('KeyD')) - Number(input.held('KeyA'))) as -1 | 0 | 1,
    turn: input.pressed('KeyX') ? 2 : input.pressed('KeyQ') ? 1 : 0,
    tilt: notches.take(input.wheelDelta()),
    fine: input.held('ShiftLeft') || input.held('ShiftRight'),
    // The bar runs to the smith's right in the vise: mouse right moves the tool toward the tip.
    alongPx: input.look().dx,
    held: input.leftHeld(),
  });

  /** Drilling direction: into the face that looks up in the jaws. */
  const drillAxis = (s: ViseState) => {
    const [nu, nv] = toolNormal(rollOf(s), 0);
    return normalAngle(Math.atan2(-nv, -nu));
  };
  const drillPlan = (piece: Readonly<Workpiece>, s: ViseState) =>
    planDrill(piece.shape, piece.holes ?? [], s.aimM, drillAxis(s), DRILL_BITS_M[s.bit]!);
  const drillBlocked = (piece: Readonly<Workpiece>, s: ViseState): string | null => {
    if (s.tool !== 'drill') return null;
    const plan = drillPlan(piece, s);
    return 'blocked' in plan ? plan.blocked : null;
  };

  /** Where the brace's bit is: at the bottom of the hole it is in, or where its new hole would start. */
  const drillTip = (piece: Readonly<Workpiece>) => {
    const plan = drillPlan(piece, state);
    const hole = 'index' in plan ? piece.holes![plan.index]! : 'start' in plan ? plan.start : null;
    return hole ? holeTip(piece.shape, hole) : undefined;
  };

  const apply = (frame: StationFrame, work: ViseWork): StationEffect[] => {
    const { piece } = frame;
    if (work.kind === 'abrade') {
      const out = passEffects(piece, work);
      lastRemoved = out.removedM3;
      workedTurns = state.turns;
      if (out.effects.length === 0 && out.limited) {
        return [{ type: 'remark', text: 'The edge is as fine as this tool can make it.', key: 'limit', everyS: 6 }];
      }
      return out.effects;
    }
    if (work.kind === 'sever') {
      const out = sever(piece.shape, work.atM, work.keep);
      if ('blocked' in out) return [{ type: 'remark', text: out.blocked }];
      lastRemoved = out.removedM3;
      // The kept part is resampled: an old snapshot's stations are not this bar's.
      shown.drop();
      // The jaws keep their grip on the same metal: a kept tip side starts at the cut.
      if (work.keep === 'tip') state = { ...state, clampM: Math.max(0.02, state.clampM - work.atM), aimM: 0 };
      state = { ...state, clampM: Math.min(state.clampM, out.keptM - 0.02), aimM: Math.min(state.aimM, out.keptM) };
      const fallenM = forge.lengthM(piece.shape) - out.keptM;
      return [
        ...(keepsEnds ? [{
          type: 'offcut', atM: work.atM, end: work.keep === 'tang' ? 'tip' : 'tang', lengthM: fallenM, areaM2: out.removedM3 / fallenM,
          tempK: hottestIn(piece, frame.snapshot!, 0, forge.lengthM(piece.shape)),
        } satisfies StationEffect] : []),
        { type: 'remove', shape: out.shape, source: out.source },
        { type: 'remark', text: `Sawn through · ${(out.keptM * 100).toFixed(1)} cm kept.` },
      ];
    }
    // Drill: deepen the hole the bit is in, or start one.
    const plan = drillPlan(piece, state);
    if ('blocked' in plan) return [{ type: 'remark', text: plan.blocked, key: 'drill', everyS: 4 }];
    const holes: Hole[] = (piece.holes ?? []).map((hole) => ({ ...hole }));
    const hole = 'index' in plan ? holes[plan.index]! : (holes.push({ ...plan.start }), holes.at(-1)!);
    const through = throughDepthM(piece.shape, hole);
    hole.depthM = Math.min(through, hole.depthM + work.depthM);
    // `isThrough`'s tolerance, as `planDrill` reads it: a strict test missed whole strokes landing a hair short of the
    // float32 chord, and the hole was then through with nothing said. Said once: a through hole blocks the bit.
    const broke = isThrough(piece.shape, hole);
    if (broke) hole.depthM = through;
    const effects: StationEffect[] = [{ type: 'holes', holes }];
    if (broke) effects.push({ type: 'remark', text: `The bit breaks through · ${hole.diameterM * 1000} mm hole.` });
    return effects;
  };

  return {
    id: 'vise',
    enter(frame) {
      // The piece may come back shorter: grip it on the bar and keep the aim out of the jaws.
      state = fitVise(state, forge.lengthM(frame.piece.shape));
      notches.reset();
      workedTurns = state.turns;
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
      const kerfAt = kerfAtM(state);
      const out = stepVise(state, intents(frame.input), {
        dtS: frame.dtS,
        lengthM,
        hasSnapshot: snapshot !== null,
        hardnessHRC: hardestIn(piece, snapshot, band.fromM, band.toM),
        throughM: extentAlong(piece.shape, stationAt(piece.shape, kerfAt), nu, nv),
        drillBlocked: drillBlocked(piece, state),
        hottestK: hottestIn(piece, snapshot, band.fromM, band.toM),
      });
      const turnsBefore = state.turns;
      state = out.state;
      const effects: StationEffect[] = [...out.effects];
      const noun = TOOL_NOUN[state.tool];
      if (noun && state.turns !== turnsBefore
        && turnedOver(piece, stationAt(piece.shape, state.aimM), workedTurns, state.turns, state.tiltRad)) {
        effects.push({ type: 'remark', text: turnedOverRemark(noun) });
        workedTurns = state.turns;
      }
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
      billet.mount(bar.position, bar.quaternion, bar.rollRad, state.aimM);
      world.bench.setVise(state.open01);

      const spec = TOOLS[state.tool];
      const tilt = state.tool === 'saw' || state.tool === 'drill' ? 0 : state.tiltRad;
      const [nu, nv] = toolNormal(shownRoll, tilt);
      const travel = state.tool === 'drill' ? 0 : (state.stroke.travel01 - 0.5) * spec.strokeM;
      const sinkM = state.tool === 'saw' ? (state.kerf?.depthM ?? 0) : 0;
      const pose = toolPose(bar, frame.piece, bandOf(state), nu, nv, {
        along: state.tool === 'drawFile', travel, sinkM, spinRad: state.tool === 'drill' ? state.stroke.travel01 * Math.PI * 2 : 0,
        at: state.tool === 'drill' ? drillTip(frame.piece) : undefined,
      });
      world.bench.holdTool(PROP_TOOL[state.tool], pose);
      return 'vise';
    },
    hud(frame) {
      const { active, piece } = frame;
      if (!active) return { prompt: null, reticle: 'hidden', charge01: null, anvil: null };
      const prompt = 'LMB stroke   ·   Shift bear down   ·   Mouse ↔ along   ·   Wheel tilt   ·   A/D slide   ·   Q turn   ·   '
        + '1 saw   2 file   3 drill   4 stones   ·   E take' + (STONES.includes(state.tool) ? `   ·   ${STONE_HINT}` : '');
      // The strip stays up while the worker answers a stroke's cut; strokes themselves wait for the live snapshot.
      const snapshot = shown.read(frame.snapshot, frame.timeS);
      if (!snapshot) return { prompt, reticle: 'hidden', charge01: null, anvil: null };
      const i = billet.stationAt(state.aimM);
      const hrc = hardestIn(piece, snapshot, bandOf(state).fromM, bandOf(state).toM);
      const drill = state.tool === 'drill' ? drillReadout(piece.shape, piece.holes ?? [], drillPlan(piece, state)) : null;
      // S1b: the saw's cut against the metal it has to go through, where the next stroke would land.
      const [nu, nv] = toolNormal(rollOf(state), 0);
      const sawAtM = kerfAtM(state);
      const sawnM = state.kerf && state.kerf.atM === sawAtM ? state.kerf.depthM : 0;
      const throughM = extentAlong(piece.shape, stationAt(piece.shape, sawAtM), nu, nv);
      const kerf = state.kerf && state.kerf.depthM > 0
        ? { atM: state.kerf.atM, depth01: state.kerf.depthM / extentAlong(piece.shape, stationAt(piece.shape, state.kerf.atM), nu, nv) }
        : undefined;
      const work = state.tool === 'saw' ? `cut ${(sawnM * 1000).toFixed(1)} / ${(throughM * 1000).toFixed(1)} mm`
        : drill ? `${drill.work}   ·   ${drill.count}`
          : edgeText(edgeAt(piece, i, { rollRad: rollOf(state), tiltRad: state.tiltRad }), TOOL_NOUN[state.tool]);
      const face = finishName(Math.max(...piece.surface.finish.subarray(i * BILLET.radial, (i + 1) * BILLET.radial)));
      return {
        prompt,
        reticle: 'hidden',
        charge01: null,
        anvil: benchReadout(piece, billet, snapshot, {
          name: `Vise   /   ${TOOLS[state.tool].name}   ·   tilt ${degrees(state.tiltRad)}`,
          stats: `${Math.round(hrc)} HRC   ·   ${work}   ·   ${face}   ·   ${Math.round(snapshot.surfaceK[i]! - 273.15)}°C`,
          aimM: state.aimM, rollRad: shownRoll, power: state.stroke.travel01, kerf,
        }),
      };
    },
    reset(piece) {
      state = newVise(forge.lengthM(piece.shape));
      shownRoll = 0;
      lastRemoved = 0;
      workedTurns = 0;
      shown.drop();
    },
    debugState: () => ({
      viseTool: state.tool, clampM: state.clampM, viseAimM: state.aimM, viseTurns: state.turns, viseTiltRad: state.tiltRad,
      stroke: state.stroke.phase, kerfDepthM: state.kerf?.depthM ?? 0, lastRemovedM3: lastRemoved,
    }),
  };
}
