/**
 * Anvil: the smith is in station focus with the bar on the face. Aim, roll, hammer face, power limit, wind-up
 * and release; the guide, finish and decorative grip; and editing a cut. Pure rule: no DOM, no three.js.
 *
 * A cut is planned by `forge`, which a rule cannot reach. The rule keeps the cut's settings and says when the
 * plan must be redrawn or applied; the controller plans it and turns an applied plan into a `remove` effect.
 */
import type { HammerKind, Pattern } from '../../contracts/billet';
import type { StationEffect } from '../../contracts/station';
import type { Grip, PieceStatus } from '../../contracts/workpiece';
import { lowerHammer, moveAim, release, startWindUp, swapFace, tickHammer, type HammerState } from '../hammering';
import { rollTarget, rollSettled, turnBar, type HandsState } from '../hands';

export const AIM_M_PER_PX = 0.0005;

/** Same names as `forge/cut.ts`, which this layer cannot import. */
export type CutMode = 'Bevel' | 'Slope' | 'Trim';

export interface CutSettings {
  mode: CutMode;
  /** Fraction of the section to cut away, 0.05..0.975. */
  depth: number;
}

export interface AnvilState {
  hammer: HammerState;
  /** The roll is the hand's; the anvil is the only station that turns it. */
  hands: HandsState;
  /** The cut being edited, or null. */
  cut: CutSettings | null;
  /** Energy of the last blow that landed (J); 0 after a cut or with fresh stock. */
  lastHit: number;
}

export interface AnvilIntents {
  /** E: lift the bar off the anvil. */
  take: boolean;
  /** C: start or cancel a cut. */
  cut: boolean;
  /** RMB: swap the hammer face, or cancel a cut. */
  secondary: boolean;
  /** The highest of 1, 2 and 3 pressed this frame: power limit, or cut mode while cutting. */
  digit: 1 | 2 | 3 | null;
  /** Shift: fine control. */
  fine: boolean;
  /** Mouse movement this frame (px), in screen space. */
  dx: number;
  dy: number;
  /** Mouse movement this frame (px) along the bar as seen from the anvil. */
  alongPx: number;
  /** X turns the bar over (2), Q a quarter turn (1), the wheel a quarter either way. */
  turn: -1 | 0 | 1 | 2;
  finish: boolean;
  grip: boolean;
  guide: boolean;
  /** LMB went down / came up this frame. */
  press: boolean;
  release: boolean;
}

export interface AnvilFacts {
  dtS: number;
  lengthM: number;
  grip: Readonly<Grip>;
  status: Readonly<PieceStatus>;
  guide: Pattern | null;
  /** Guides in the order P cycles through them. */
  guides: readonly Pattern[];
  /** The worker has a snapshot of the current bar: blows and cuts wait for one. */
  hasSnapshot: boolean;
  /** The plan on screen for `state.cut`, as the controller last drew it. */
  plan: { blocked?: string; removed: number; lengthAfterM: number } | null;
}

export interface AnvilStep {
  state: AnvilState;
  effects: StationEffect[];
  /** `plan`: redraw the cut for the new settings. `apply`: commit the plan on screen. */
  cut: 'keep' | 'plan' | 'apply';
  camera: { anvilFocus: boolean; watchHearth: boolean };
}

const FOCUS = { anvilFocus: true, watchHearth: false };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const CUT_MODES: Record<1 | 2 | 3, CutMode> = { 1: 'Bevel', 2: 'Slope', 3: 'Trim' };
const LIMITS: Record<1 | 2 | 3, number> = { 1: .2, 2: .6, 3: 1 };
const FACE_REMARK: Record<HammerKind, string> = { face: 'The flat face.', peen: 'The cross-peen.' };

export const newAnvil = (hammer: HammerState, hands: HandsState): AnvilState => ({ hammer, hands, cut: null, lastHit: 0 });

/** One frame at the anvil. */
export function stepAnvil(state: AnvilState, intents: AnvilIntents, facts: AnvilFacts): AnvilStep {
  const done = (next: AnvilState, effects: StationEffect[] = [], cut: AnvilStep['cut'] = 'keep'): AnvilStep =>
    ({ state: next, effects, cut, camera: FOCUS });

  if (intents.take) {
    return {
      state: { ...state, cut: null },
      effects: [{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }],
      cut: 'keep',
      camera: { anvilFocus: false, watchHearth: false },
    };
  }
  if (state.cut && (intents.cut || intents.secondary)) return done({ ...state, cut: null });
  if (state.cut || (intents.cut && state.hammer.phase === 'ready')) return editCut(state, intents, facts);
  if (state.hammer.phase === 'ready' && intents.finish) {
    const finished = !facts.status.finished;
    return done(state, [
      { type: 'status', patch: { finished } },
      { type: 'remark', text: finished ? 'Finished. Keep shaping or press H to change the grip.' : 'Finish removed. Your shape is unchanged.' },
    ]);
  }

  const effects: StationEffect[] = [];
  if (facts.status.finished && intents.grip) {
    const decorativeGrip = !facts.status.decorativeGrip;
    effects.push(
      { type: 'status', patch: { decorativeGrip } },
      { type: 'remark', text: decorativeGrip ? 'Wood and brass grip.' : 'Bare metal.' },
    );
  }
  let { hammer, hands, lastHit } = state;
  if (hammer.phase !== 'down') {
    hammer = moveAim(hammer, intents.alongPx * AIM_M_PER_PX * (intents.fine ? .25 : 1), facts.lengthM, facts.grip);
    if (intents.guide) {
      const { guides, guide } = facts;
      const next = guides[guide ? guides.indexOf(guide) + 1 : 0] ?? null;
      effects.push({ type: 'guide', guide: next }, { type: 'remark', text: next ? 'Outline only. Press X to flip the work.' : 'Guide hidden.' });
    }
    if (intents.digit) hammer = { ...hammer, limit01: LIMITS[intents.digit] };
    if (intents.turn) hands = turnBar(hands, intents.turn);
    if (intents.secondary) {
      hammer = swapFace(hammer);
      effects.push({ type: 'remark', text: FACE_REMARK[hammer.kind] });
    }
    if (intents.press) hammer = startWindUp(hammer);
    if (intents.release) hammer = release(hammer);
  }

  const swung = tickHammer(hammer, facts.dtS, true);
  hammer = swung.state;
  if (swung.impact && facts.hasSnapshot) {
    lastHit = swung.impact.energyJ;
    effects.push({
      type: 'strike',
      blow: { atM: hammer.aimM, rollRad: rollTarget(hands), energyJ: swung.impact.energyJ, hammer: hammer.kind },
      energy01: swung.impact.energy01,
    });
  }
  return done({ ...state, hammer, hands, lastHit }, effects);
}

function editCut(state: AnvilState, intents: AnvilIntents, facts: AnvilFacts): AnvilStep {
  const { cut } = state;
  const mode = intents.digit ? CUT_MODES[intents.digit] : cut?.mode ?? 'Bevel';
  const depth = clamp((cut?.depth ?? .5) - intents.dy * (intents.fine ? .00075 : .003), .05, .975);
  const hands = intents.turn ? turnBar(state.hands, intents.turn) : state.hands;
  const hammer = moveAim(state.hammer, intents.dx * AIM_M_PER_PX * (intents.fine ? .25 : 1), facts.lengthM, facts.grip);
  const edited = { ...state, hammer, hands, cut: { mode, depth } };
  const step = (next: AnvilState, effects: StationEffect[], action: AnvilStep['cut']): AnvilStep =>
    ({ state: next, effects, cut: action, camera: FOCUS });

  if (!cut || mode !== cut.mode || intents.dx !== 0 || intents.turn !== 0 || depth !== cut.depth) {
    return step(edited, cut ? [] : [{ type: 'remark', text: '' }], 'plan');
  }
  // Never apply a different plan from the one on screen.
  const { plan } = facts;
  if (!plan || !intents.press || !facts.hasSnapshot) return step(edited, [], 'keep');
  if (plan.blocked) return step(edited, [{ type: 'remark', text: plan.blocked }], 'keep');
  if (!rollSettled(hands)) return step(edited, [], 'keep');
  return step(
    { ...edited, hammer: moveAim(hammer, 0, plan.lengthAfterM, facts.grip), cut: null, lastHit: 0 },
    [{ type: 'remark', text: `${mode} · ${(plan.removed * 1e6).toFixed(2)} cm³ removed` }],
    'apply',
  );
}

/** Leaving the anvil, losing focus or taking fresh stock: nothing half-done may fire later. */
export const releaseAnvil = (state: AnvilState): AnvilState => ({ ...state, hammer: lowerHammer(state.hammer), cut: null });
