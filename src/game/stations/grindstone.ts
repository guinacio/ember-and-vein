/**
 * Grindstone (M6): a treadle sandstone wheel. The smith pedals it up to speed and presses the piece to the rim at
 * an angle. Removal follows pressure and wheel speed; friction heats the steel under the wheel, and a wet wheel
 * carries most of that heat away. Pure rule: no DOM, no three.js.
 *
 * Like the vise, the rule says what to grind and how much heat to put where; the controller asks `forge` for the
 * new shape and sends the heat to the worker as a `friction` effect.
 */
import type { BenchSound } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import { FINISH, type FinishLevel } from '../../contracts/workpiece';
import { restingTreadle, stepTreadle, TREADLE, type TreadleState } from '../treadle';

export const GRIND = {
  /** Half the length of bar across the wheel's face (m). */
  halfBandM: 0.012,
  /** Depth ground per second at full wheel speed and light pressure (m/s). */
  rateMPerS: 0.00012,
  /** Above this hardness the stone cuts at half the rate. */
  hardHRC: 45,
  /** Pressing force (N), light and bearing down. */
  pressN: 25,
  bearN: 60,
  /** Rim speed at speed01 = 1 (m/s), and the friction coefficient of sandstone on steel. */
  rimMPerS: 3,
  mu: 0.5,
  /** Share of the friction power that goes into the steel, dry and wet. */
  intoSteelDry: 0.7,
  intoSteelWet: 0.12,
  /** Seconds of contact between applied grinds, and between friction commands. */
  grindEveryS: 0.5,
  heatEveryS: 0.1,
  /** The trough empties in this many seconds of the wheel at full speed. */
  drainS: 180,
  /** Below this the wheel is dry. */
  wetAbove01: 0.02,
  finish: FINISH.ground as FinishLevel,
  minEdgeM: 0.0003,
  tiltStepRad: (5 * Math.PI) / 180,
  fineTiltStepRad: Math.PI / 180,
  maxTiltRad: (80 * Math.PI) / 180,
  /** The hands hold this much of the held end (m): the wheel cannot reach it. */
  heldM: 0.04,
  /**
   * Grinding sparks (docs/18 G4), which show where the wheel bites: thrown about this often (s), this many a second
   * at full wheel speed pressed light and dry; bearing down throws more, and a wet wheel only a few. They are hot
   * swarf, drawn at `sparkK` whatever the bar's heat.
   */
  sparkEveryS: 0.1,
  sparksPerS: 60,
  sparksWet: 0.15,
  sparkK: 1600,
} as const;

export interface GrindState {
  /** Work point along the bar, on the wheel (m from the tang end). */
  aimM: number;
  turns: number;
  tiltRad: number;
  treadle: TreadleState;
  /** Water in the trough, 0..1. */
  water01: number;
  /** Pressed to the wheel this frame. */
  pressing: boolean;
  /** Depth ground since the last applied grind (m), and the contact time it took (s). */
  pendingM: number;
  pendingS: number;
  /** The stretch of bar the wheel has touched since the last applied grind (m); empty while from > to. */
  spanFromM: number;
  spanToM: number;
  /** Friction heat not yet sent (J), and for how long it has gathered (s). */
  heatJ: number;
  heatS: number;
  /** Sparks owed but not yet thrown, and for how long they have gathered (s). */
  sparksOwed: number;
  sparkS: number;
}

export interface GrindIntents {
  take: boolean;
  /** Space held: tread the pedal. */
  pedal: boolean;
  /** LMB held: press the piece to the wheel. */
  press: boolean;
  /** Shift: bear down, and fine aim and tilt. */
  fine: boolean;
  alongPx: number;
  /** Wheel notches this frame, signed: each tilts the piece one step. */
  tilt: number;
  turn: 0 | 1 | 2;
  /** T: fill the trough from the bucket. */
  fill: boolean;
}

export interface GrindFacts {
  dtS: number;
  lengthM: number;
  hasSnapshot: boolean;
  /** Hardest steel under the wheel (HRC). */
  hardnessHRC: number;
}

export interface GrindWork {
  fromM: number;
  toM: number;
  depthM: number;
  rollRad: number;
  tiltRad: number;
  minEdgeM: number;
  finish: FinishLevel;
}

export interface GrindStep {
  state: GrindState;
  effects: StationEffect[];
  /** Material to grind away this frame. */
  work: GrindWork | null;
  /** Friction heat to put into the band this frame. */
  heat: { fromM: number; toM: number; joules: number } | null;
  /** Sparks to throw off the rim at the bite this frame (0 most frames). */
  sparks: number;
  sound: BenchSound | null;
  camera: { anvilFocus: boolean; watchHearth: boolean };
}

const FOCUS = { anvilFocus: true, watchHearth: false };
const EMPTY_SPAN = { spanFromM: Infinity, spanToM: -Infinity } as const;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const grindRoll = (state: Pick<GrindState, 'turns'>) => (state.turns * Math.PI) / 2;
export const isWet = (state: Pick<GrindState, 'water01'>) => state.water01 > GRIND.wetAbove01;

/** Friction power into the steel (W) for this wheel speed, pressure and trough. */
export function frictionW(speed01: number, bearing: boolean, wet: boolean): number {
  const power = GRIND.mu * (bearing ? GRIND.bearN : GRIND.pressN) * GRIND.rimMPerS * Math.max(0, speed01);
  return power * (wet ? GRIND.intoSteelWet : GRIND.intoSteelDry);
}

export function newGrind(lengthM: number): GrindState {
  return {
    aimM: clamp(lengthM - 0.04, GRIND.heldM, lengthM), turns: 0, tiltRad: 0, treadle: restingTreadle, water01: 0,
    pressing: false, pendingM: 0, pendingS: 0, heatJ: 0, heatS: 0, sparksOwed: 0, sparkS: 0, ...EMPTY_SPAN,
  };
}

/** One frame at the grindstone. */
export function stepGrind(state: GrindState, intents: GrindIntents, facts: GrindFacts): GrindStep {
  if (intents.take) {
    return {
      state: { ...state, pressing: false, pendingM: 0, pendingS: 0, heatJ: 0, heatS: 0, sparksOwed: 0, sparkS: 0 },
      effects: [{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }],
      work: null, heat: null, sparks: 0, sound: null, camera: { anvilFocus: false, watchHearth: false },
    };
  }
  const effects: StationEffect[] = [];
  let next: GrindState = { ...state };
  if (intents.fill) {
    next.water01 = 1;
    effects.push({ type: 'remark', text: 'You fill the trough from the bucket. The wheel runs wet.' });
  }
  if (intents.turn) next.turns = (next.turns + intents.turn) % 4;
  if (intents.tilt) {
    const step = intents.fine ? GRIND.fineTiltStepRad : GRIND.tiltStepRad;
    next.tiltRad = clamp(next.tiltRad + intents.tilt * step, -GRIND.maxTiltRad, GRIND.maxTiltRad);
  }
  next.aimM = clamp(next.aimM + intents.alongPx * 0.0004 * (intents.fine ? 0.25 : 1), GRIND.heldM, facts.lengthM);

  const pressing = intents.press;
  const bearing = pressing && intents.fine;
  const loadN = pressing ? (bearing ? GRIND.bearN : GRIND.pressN) : 0;
  next.treadle = stepTreadle(next.treadle, intents.pedal, loadN, facts.dtS);
  const speed01 = next.treadle.speed01;
  next.water01 = clamp(next.water01 - (facts.dtS / GRIND.drainS) * Math.min(1, speed01), 0, 1);
  next.pressing = pressing;
  const wet = isWet(next);
  const fromM = next.aimM - GRIND.halfBandM, toM = next.aimM + GRIND.halfBandM;

  let work: GrindWork | null = null;
  let heat: GrindStep['heat'] = null;
  let sparks = 0;
  const cutting = pressing && speed01 > 0.02 && facts.hasSnapshot;
  if (cutting) {
    const hard = facts.hardnessHRC > GRIND.hardHRC ? 0.5 : 1;
    next.pendingM += GRIND.rateMPerS * speed01 * (bearing ? 2.2 : 1) * hard * facts.dtS;
    next.pendingS += facts.dtS;
    next.heatJ += frictionW(speed01, bearing, wet) * facts.dtS;
    next.heatS += facts.dtS;
    next.spanFromM = Math.min(next.spanFromM, fromM);
    next.spanToM = Math.max(next.spanToM, toM);
    const spanM = next.spanToM - next.spanFromM;
    // Sweeping the piece across the wheel spreads the same metal over all it touched, not the last band only.
    if (next.pendingS >= GRIND.grindEveryS || spanM >= 4 * GRIND.halfBandM) {
      work = {
        fromM: next.spanFromM, toM: next.spanToM, depthM: next.pendingM * (2 * GRIND.halfBandM) / spanM,
        rollRad: grindRoll(next), tiltRad: next.tiltRad, minEdgeM: GRIND.minEdgeM, finish: GRIND.finish,
      };
      Object.assign(next, EMPTY_SPAN, { pendingM: 0, pendingS: 0 });
    }
    if (next.heatS >= GRIND.heatEveryS) {
      heat = { fromM, toM, joules: next.heatJ };
      next.heatJ = 0;
      next.heatS = 0;
    }
    next.sparksOwed += GRIND.sparksPerS * Math.min(1, speed01) * (bearing ? 2.2 : 1) * (wet ? GRIND.sparksWet : 1) * facts.dtS;
    next.sparkS += facts.dtS;
    if (next.sparkS >= GRIND.sparkEveryS) {
      sparks = Math.floor(next.sparksOwed);
      next.sparksOwed -= sparks;
      next.sparkS = 0;
    }
  } else if (!pressing) {
    next.pendingM = next.pendingS = next.heatJ = next.heatS = next.sparksOwed = next.sparkS = 0;
    Object.assign(next, EMPTY_SPAN);
  }
  if (pressing && speed01 <= 0.02) {
    effects.push({ type: 'remark', text: 'The wheel is still. Tread the pedal — Space, in a steady rhythm.', key: 'still', everyS: 10 });
  }
  if (cutting && !wet) {
    effects.push({ type: 'remark', text: 'The trough is dry. Grinding dry heats the edge — T fills it.', key: 'dry', everyS: 30 });
  }

  const sound: BenchSound | null = speed01 > 0.01
    ? { tool: 'grind', speed01: Math.min(1, speed01), bite01: cutting ? (bearing ? 1 : 0.6) : 0, hardnessHRC: facts.hardnessHRC, wet }
    : null;
  return { state: next, effects, work, heat, sparks, sound, camera: FOCUS };
}

/**
 * The wheel left alone for `awayS` while the smith is elsewhere: it runs down with the treadle's time constant and
 * keeps throwing water from the trough while it turns.
 */
export function idleGrind(state: GrindState, awayS: number): GrindState {
  if (!(awayS > 0)) return state;
  const s0 = state.treadle.speed01;
  const k = Math.exp(-awayS / TREADLE.spinDownS);
  const speed01 = s0 * k < 0.003 ? 0 : s0 * k;
  const drained = (Math.min(1, s0) * TREADLE.spinDownS * (1 - k)) / GRIND.drainS;
  return { ...state, treadle: { pedal01: 0, speed01 }, water01: clamp(state.water01 - drained, 0, 1) };
}

/** Leaving the wheel or losing focus: stop pressing; the wheel keeps turning. */
export const releaseGrind = (state: GrindState): GrindState =>
  ({ ...state, ...EMPTY_SPAN, pressing: false, pendingM: 0, pendingS: 0, heatJ: 0, heatS: 0, sparksOwed: 0, sparkS: 0 });
