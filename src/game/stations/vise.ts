/**
 * Vise (M6): the piece is clamped in the leg vise at the workbench, and the smith saws, files, drills and stones
 * it. Pure rule: no DOM, no three.js.
 *
 * The rule decides when a stroke lands and how much it takes, from the stroke rhythm and the hardness under the
 * tool. Material removal needs `forge`, which a rule cannot reach: the rule says what work to do (`ViseWork`) and the
 * controller turns it into `remove`, `surface` and `holes` effects, as the anvil controller does with a cut plan.
 */
import type { BenchSound } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import { FINISH, type FinishLevel } from '../../contracts/workpiece';
import { DRILL_BITS_M, DRILL_M_PER_TURN, THROUGH_TOL_M } from '../holes';
import { restingStroke, stepStroke, type StrokeState } from '../stroke';

export type ViseTool = 'saw' | 'file' | 'drawFile' | 'drill' | 'coarseStone' | 'fineStone' | 'strop';

export interface ToolSpec {
  name: string;
  /** Half the length of bar under the tool (m). */
  halfBandM: number;
  /** Depth per full push stroke (m): kerf depth for the saw, hole depth for the drill. */
  biteM: number;
  /** Bites only below this hardness (HRC); null for abrasives, which cut anything. */
  hardLimitHRC: number | null;
  /** Finish the tool leaves on the faces it makes. */
  finish: FinishLevel;
  /** Finest edge the tool can make (m); 0: no limit. */
  minEdgeM: number;
  sound: BenchSound['tool'];
  /** Stroke length shown (m). */
  strokeM: number;
}

export const TOOLS: Record<ViseTool, ToolSpec> = {
  saw: { name: 'Hacksaw', halfBandM: 0.0005, biteM: 0.0012, hardLimitHRC: 50, finish: FINISH.filed, minEdgeM: 0, sound: 'saw', strokeM: 0.12 },
  file: { name: 'Bastard file · cross-filing', halfBandM: 0.01, biteM: 0.00006, hardLimitHRC: 45, finish: FINISH.filed, minEdgeM: 0.0005, sound: 'file', strokeM: 0.1 },
  drawFile: { name: 'Bastard file · draw-filing', halfBandM: 0.03, biteM: 0.000015, hardLimitHRC: 45, finish: FINISH.ground, minEdgeM: 0.0005, sound: 'file', strokeM: 0.06 },
  drill: { name: 'Brace drill', halfBandM: 0.0025, biteM: DRILL_M_PER_TURN, hardLimitHRC: 45, finish: FINISH.filed, minEdgeM: 0, sound: 'drill', strokeM: 0 },
  coarseStone: { name: 'Coarse stone', halfBandM: 0.015, biteM: 0.00001, hardLimitHRC: null, finish: FINISH.ground, minEdgeM: 0.0003, sound: 'stone', strokeM: 0.08 },
  fineStone: { name: 'Fine stone', halfBandM: 0.015, biteM: 0.000003, hardLimitHRC: null, finish: FINISH.polished, minEdgeM: 0.00015, sound: 'stone', strokeM: 0.08 },
  strop: { name: 'Leather strop', halfBandM: 0.025, biteM: 0.0000005, hardLimitHRC: null, finish: FINISH.polished, minEdgeM: 0.00008, sound: 'strop', strokeM: 0.1 },
};

export const VISE = {
  /** Half the width of the jaws along the bar (m): no tool works inside them. */
  jawHalfM: 0.05,
  /** How fast A / D slide the piece through the loosened jaws (m/s). */
  slideMPerS: 0.08,
  tiltStepRad: (5 * Math.PI) / 180,
  fineTiltStepRad: Math.PI / 180,
  maxTiltRad: (80 * Math.PI) / 180,
  /** A severed piece shorter than this cannot be kept (m). */
  minKeptM: 0.06,
  /** Bearing down multiplies the bite. */
  bearDown: 1.6,
  /** A push shorter than this fraction of a stroke does nothing. */
  minPush01: 0.05,
  /**
   * Hotter than this under the band (K, 300 °C), a hardened tool skates: a file's, a saw's or a bit's temper draws
   * above about 200–300 °C, so a smith lets the work cool first. The stones and the strop do not care.
   */
  hotK: 573,
  /** Seconds between repeats of the too-hot remark. */
  hotEveryS: 6,
} as const;

/** 1 below 30 HRC, falling to 0 at the tool's limit: the file test. */
export function hardFactor(limitHRC: number | null, hardnessHRC: number): number {
  if (limitHRC === null) return 1;
  if (!(hardnessHRC < limitHRC)) return 0;
  return Math.min(1, (limitHRC - hardnessHRC) / (limitHRC - 30));
}

export interface ViseState {
  tool: ViseTool;
  /** Drill bit: index into `DRILL_BITS_M`. */
  bit: number;
  /** Where along the bar the jaws grip it (m from the tang end). */
  clampM: number;
  /** Quarter turns of the piece in the jaws. */
  turns: number;
  /** Tool tilt about the bar (rad), 0 = square to the top face. */
  tiltRad: number;
  /** Work point along the bar (m). */
  aimM: number;
  stroke: StrokeState;
  /** A saw cut in progress: where, and how deep (m). Lost when the piece leaves the vise, turns or slides in the jaws. */
  kerf: { atM: number; depthM: number } | null;
  /** Jaws loosened 0..1, while the piece slides. */
  open01: number;
}

export interface ViseIntents {
  /** E: loosen the vise and take the piece. */
  take: boolean;
  /** 1 saw, 2 file (again: cross / draw), 3 drill (again: bit), 4 stones (again: coarse, fine, strop). */
  digit: 1 | 2 | 3 | 4 | null;
  /** A / D held: slide the piece through the jaws. */
  slide: -1 | 0 | 1;
  /** Q a quarter turn, X over. */
  turn: 0 | 1 | 2;
  /** Wheel notches this frame, signed: each tilts the tool one step. */
  tilt: number;
  /** Shift: fine tilt, fine aim, and bear down on a stroke. */
  fine: boolean;
  /** Mouse movement along the bar this frame (px). */
  alongPx: number;
  /** LMB held: push the stroke. */
  held: boolean;
}

export interface ViseFacts {
  dtS: number;
  lengthM: number;
  /** The worker has a snapshot of the current bar: strokes wait for one (they read its hardness). */
  hasSnapshot: boolean;
  /** Hardest steel under the tool (HRC). */
  hardnessHRC: number;
  /** Saw: depth to cut through at the kerf (or the work point) (m). */
  throughM: number;
  /** Drill: why a hole cannot be drilled at the work point, or null. */
  drillBlocked: string | null;
  /** Hottest surface under the tool (K); missing reads as cold. */
  hottestK?: number;
}

export type ViseWork =
  | { kind: 'abrade'; fromM: number; toM: number; depthM: number; rollRad: number; tiltRad: number; minEdgeM: number; finish: FinishLevel }
  | { kind: 'sever'; atM: number; keep: 'tang' | 'tip' }
  | { kind: 'drill'; atM: number; depthM: number; diameterM: number; rollRad: number };

export interface ViseStep {
  state: ViseState;
  effects: StationEffect[];
  /** Work the controller must do this frame, or null. */
  work: ViseWork | null;
  sound: BenchSound | null;
  camera: { anvilFocus: boolean; watchHearth: boolean };
}

const FOCUS = { anvilFocus: true, watchHearth: false };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const STONES: ViseTool[] = ['coarseStone', 'fineStone', 'strop'];
const SKATE: Partial<Record<ViseTool, string>> = {
  saw: 'The saw skates. This steel is hard.',
  file: 'The file skates. This steel is hard.',
  drawFile: 'The file skates. This steel is hard.',
  drill: 'The bit skids. This steel is hard.',
};
/** V2: what a hardened tool would do to itself on hot steel, and the cure. */
const TOO_HOT: Partial<Record<ViseTool, string>> = {
  saw: "Too hot to saw: it would draw the saw's temper. Let it cool, or cool it in the tub.",
  file: "Too hot to file: it would draw the file's temper. Let it cool, or cool it in the tub.",
  drawFile: "Too hot to file: it would draw the file's temper. Let it cool, or cool it in the tub.",
  drill: "Too hot to drill: it would draw the bit's temper. Let it cool, or cool it in the tub.",
};

export const rollOf = (state: Pick<ViseState, 'turns'>) => (state.turns * Math.PI) / 2;
export const bandOf = (state: Pick<ViseState, 'tool' | 'aimM'>) => {
  const half = TOOLS[state.tool].halfBandM;
  return { fromM: state.aimM - half, toM: state.aimM + half };
};

/** The tool's band at `aimM` would overlap the jaws gripping at `clampM`. */
export const inJaws = (aimM: number, clampM: number, halfBandM: number) =>
  Math.abs(aimM - clampM) < VISE.jawHalfM + halfBandM - 1e-9;

/** Keeps the tool off the jaws, on the side it came from if it can, and on the bar. */
export function allowedAim(aimM: number, previousM: number, clampM: number, halfBandM: number, lengthM: number): number {
  const lo = clampM - VISE.jawHalfM - halfBandM, hi = clampM + VISE.jawHalfM + halfBandM;
  let aim = clamp(aimM, 0, lengthM);
  if (aim > lo && aim < hi) {
    const preferHi = previousM >= clampM;
    aim = (preferHi && hi <= lengthM) || lo < 0 ? hi : lo;
  }
  return clamp(aim, 0, lengthM);
}

/**
 * Where the saw cuts this stroke: in the kerf it is in (within 2 mm of the aim), or a new kerf at the aim. The aim
 * never moves on the frame a push ends, so the controller reads the same place from the state before the step.
 */
export const kerfAtM = (s: Pick<ViseState, 'kerf' | 'aimM'>): number =>
  s.kerf && Math.abs(s.kerf.atM - s.aimM) < 0.002 ? s.kerf.atM : s.aimM;

/** The vise state for a piece of `lengthM` (it may come back shorter): the grip on the bar, the aim out of the jaws. */
export function fitVise(state: ViseState, lengthM: number): ViseState {
  const clampM = Math.min(Math.max(state.clampM, 0.02), lengthM - 0.02);
  const aim = Math.min(state.aimM, lengthM);
  return { ...state, clampM, aimM: allowedAim(aim, aim, clampM, TOOLS[state.tool].halfBandM, lengthM) };
}

export function newVise(lengthM: number): ViseState {
  const clampM = Math.min(0.05, lengthM / 4);
  const state: ViseState = {
    tool: 'file', bit: 0, clampM, turns: 0, tiltRad: 0, aimM: 0, stroke: restingStroke, kerf: null, open01: 0,
  };
  const want = Math.min(lengthM - 0.02, clampM + VISE.jawHalfM + 0.1);
  return { ...state, aimM: allowedAim(want, want, clampM, TOOLS.file.halfBandM, lengthM) };
}

/** One frame at the vise. */
export function stepVise(state: ViseState, intents: ViseIntents, facts: ViseFacts): ViseStep {
  if (intents.take) {
    return {
      state: { ...state, stroke: restingStroke, kerf: null, open01: 1 },
      effects: [{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }],
      work: null, sound: null, camera: { anvilFocus: false, watchHearth: false },
    };
  }
  const effects: StationEffect[] = [];
  let next: ViseState = { ...state };

  if (intents.digit) {
    const tool = chooseTool(next.tool, intents.digit);
    const bit = intents.digit === 3 && next.tool === 'drill' ? (next.bit + 1) % DRILL_BITS_M.length : next.bit;
    next = { ...next, tool, bit, stroke: restingStroke };
    const detail = tool === 'drill' ? ` · ${DRILL_BITS_M[bit]! * 1000} mm bit` : '';
    effects.push({ type: 'remark', text: `${TOOLS[tool].name}${detail}.` });
  }
  if (intents.turn) {
    if (next.kerf && next.kerf.depthM > 0) effects.push({ type: 'remark', text: 'Turning it in the jaws loses the saw cut.' });
    next = { ...next, turns: (next.turns + intents.turn) % 4, kerf: null, stroke: restingStroke };
  }
  if (intents.tilt) {
    const step = intents.fine ? VISE.fineTiltStepRad : VISE.tiltStepRad;
    next = { ...next, tiltRad: clamp(next.tiltRad + intents.tilt * step, -VISE.maxTiltRad, VISE.maxTiltRad) };
  }
  const sliding = intents.slide !== 0 && next.stroke.phase !== 'push';
  if (sliding) {
    if (next.kerf && next.kerf.depthM > 0) effects.push({ type: 'remark', text: 'Sliding it in the jaws loses the saw cut.' });
    next = {
      ...next, kerf: null,
      clampM: clamp(next.clampM + intents.slide * VISE.slideMPerS * facts.dtS, 0.02, facts.lengthM - 0.02),
    };
  }
  next.open01 = clamp(next.open01 + (sliding ? 1 : -1) * 6 * facts.dtS, 0, 1);
  const spec = TOOLS[next.tool];
  if (next.stroke.phase !== 'push') {
    const want = next.aimM + intents.alongPx * 0.0004 * (intents.fine ? 0.25 : 1);
    next.aimM = allowedAim(want, next.aimM, next.clampM, spec.halfBandM, facts.lengthM);
  }

  // A loose piece cannot be worked: the stroke waits until the jaws close.
  const stroked = stepStroke(next.stroke, intents.held && next.open01 === 0, facts.dtS);
  next.stroke = stroked.state;
  const hardness = hardFactor(spec.hardLimitHRC, facts.hardnessHRC);
  // V2: a hardened tool on hot steel skates as on hard steel. Hard is said first: cooling would not cure that.
  const tooHot = spec.hardLimitHRC !== null && hardness > 0 && (facts.hottestK ?? 0) > VISE.hotK;
  const factor = tooHot ? 0 : hardness;
  const bear = intents.fine ? VISE.bearDown : 1;
  let work: ViseWork | null = null;

  if (stroked.ended !== null && stroked.ended >= VISE.minPush01 && facts.hasSnapshot) {
    const push = stroked.ended;
    if (inJaws(next.aimM, next.clampM, spec.halfBandM)) {
      // A short piece can leave no room outside the jaws: the tool would strike the vise.
      effects.push({ type: 'remark', text: 'No room to work outside the jaws. Slide it (A/D) to clamp it by one end.', key: 'jaws', everyS: 4 });
    } else if (tooHot) {
      effects.push({ type: 'remark', text: TOO_HOT[next.tool]!, key: 'hot', everyS: VISE.hotEveryS });
    } else if (factor === 0) {
      effects.push({ type: 'remark', text: SKATE[next.tool]!, key: 'skate', everyS: 4 });
    } else if (next.tool === 'saw') {
      const kerf = next.kerf && kerfAtM(next) === next.kerf.atM ? next.kerf : { atM: next.aimM, depthM: 0 };
      const depthM = kerf.depthM + spec.biteM * push * factor * bear;
      // The same tolerance as a bore: whole strokes that reach the far face exactly land a hair short in float32.
      if (depthM >= facts.throughM - THROUGH_TOL_M) {
        const keep = next.clampM <= kerf.atM ? 'tang' : 'tip';
        const keptM = keep === 'tang' ? kerf.atM : facts.lengthM - kerf.atM;
        if (keptM < VISE.minKeptM) {
          effects.push({ type: 'remark', text: 'Too short to keep. Clamp the piece by the part you want.', key: 'short', everyS: 4 });
          next.kerf = { atM: kerf.atM, depthM: Math.max(kerf.depthM, facts.throughM * 0.98) };
        } else {
          work = { kind: 'sever', atM: kerf.atM, keep };
          next.kerf = null;
        }
      } else {
        next.kerf = { atM: kerf.atM, depthM };
      }
    } else if (next.tool === 'drill') {
      if (facts.drillBlocked) effects.push({ type: 'remark', text: facts.drillBlocked, key: 'drill', everyS: 4 });
      else work = { kind: 'drill', atM: next.aimM, depthM: spec.biteM * push * factor * bear, diameterM: DRILL_BITS_M[next.bit]!, rollRad: rollOf(next) };
    } else {
      const { fromM, toM } = bandOf(next);
      work = {
        kind: 'abrade', fromM, toM, depthM: spec.biteM * push * factor * bear,
        rollRad: rollOf(next), tiltRad: next.tiltRad, minEdgeM: spec.minEdgeM, finish: spec.finish,
      };
    }
  }

  const pushing = next.stroke.phase === 'push';
  const sound: BenchSound | null = pushing
    ? { tool: spec.sound, speed01: 1, bite01: factor * (bear > 1 ? 1 : 0.7), hardnessHRC: facts.hardnessHRC, wet: false }
    : next.stroke.travel01 > 0 && next.stroke.phase === 'back'
      ? { tool: spec.sound, speed01: 0.35, bite01: 0, hardnessHRC: facts.hardnessHRC, wet: false }
      : null;
  return { state: next, effects, work, sound, camera: FOCUS };
}

function chooseTool(current: ViseTool, digit: 1 | 2 | 3 | 4): ViseTool {
  if (digit === 1) return 'saw';
  if (digit === 2) return current === 'file' ? 'drawFile' : 'file';
  if (digit === 3) return 'drill';
  const at = STONES.indexOf(current);
  return at < 0 ? 'coarseStone' : STONES[(at + 1) % STONES.length]!;
}

/** Leaving the vise or losing focus: nothing half-done may fire later. */
export const releaseVise = (state: ViseState): ViseState => ({ ...state, stroke: restingStroke });
