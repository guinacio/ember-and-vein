/**
 * Anvil: the smith is in station focus with the bar on the anvil, tongs in the left hand and hammer in the right.
 * Moving the bar (slide, push, roll, tilt, regrip), aim along and across, hammer face and angle, power limit,
 * wind-up and release; the guide, finish and decorative grip; and editing a cut. Pure rule: no DOM, no three.js.
 *
 * The bar's pose is resolved against the anvil (`game/pose.ts`) and rests on whatever is under it
 * (`game/contact.ts`). A blow uses the pose as shown: the roll the bar is drawn at, and the support under the aim.
 *
 * A cut is planned by `forge`, which a rule cannot reach. The rule keeps the cut's settings and says when the
 * plan must be redrawn or applied; the controller plans it and turns an applied plan into a `remove` effect.
 */
import type { AnvilGeometry } from '../../contracts/anvil';
import type { BilletShape, Pattern, StrikeInput, StrikeResult } from '../../contracts/billet';
import { SUPPORT_KINDS, type BarContact, type BarPose, type SupportKind } from '../../contracts/handling';
import type { StationEffect } from '../../contracts/station';
import type { Grip, PieceStatus } from '../../contracts/workpiece';
import { hornRadiusAt, newContact, solveContact, strikeMovesMetal, strikeRest, strikeSupport, supportKind, type StrikeSupport } from '../contact';
import { fromHeld, maxBiteM, otherEnd } from '../grip';
import { guideRemark, lastGuide, nextGuide } from '../guidance';
import {
  onAnvil, PROP_AT_END_M, propOf, propWords, REACH_FULL_M, slideToFace, wayOut, type Prop, type SlideKey, type Stance, type WayOut,
  type WayOutAdvice,
} from '../prop';
import {
  cycleDie, hammerDie, lowerHammer, moveAcross, moveAim, POWER_CAPS, release, startWindUp, tickHammer, tiltHammer,
  type HammerDie, type HammerState,
} from '../hammering';
import { rollBy, rollSettled, snapQuarter, squareRoll, squareUp, turnBar, type HandsState } from '../hands';
import { ANVIL_HOME, HORN_HOME, REACH, resolvePose, type PoseContext } from '../pose';
import { metalAtReach } from '../spine';

export const AIM_M_PER_PX = 0.0005;

export const CUT_NEEDS_TANG = 'Take the tang end in the tongs (tap G) to cut.';

/** Why a blow moved no metal, and the way out. `lifted` has its own words: `propRemark`. */
const UNSUPPORTED_REMARK = {
  none: 'Nothing under it — the bar just swings in the tongs.',
  air: 'Nothing under the bar there — the blow has no anvil to work against.',
  tilted: 'The tilt holds that end off the anvil — raise the tongs (hold the right mouse button), or X to level.',
} as const;
/** The aim has gone past an end of the face, and one key brings it back. */
const slideBackRemark = (key: SlideKey): string => `Nothing under the bar there — hold ${key} to slide it back over the face.`;

/**
 * Keys of the remarks about what the bar rests on. They go stale once a blow lands and once the bar leaves the
 * anvil, so the effects applier clears them then (docs/16 A2).
 */
export const NO_LINE_CUT = 'Iron does not cut on a line. Part it on the hardy (T), or saw it at the vise.';

/** What T puts to work, in order: the hammer alone, or with a tool from the anvil's own kit under or over the bar. */
export const ANVIL_TOOLS = ['hammer', 'hardy', 'punch', 'drift'] as const;
export type AnvilTool = (typeof ANVIL_TOOLS)[number];
const TOOL_REMARK: Record<AnvilTool, string> = {
  hammer: 'The hammer alone.',
  hardy: 'The hardy stands in its square hole, with the bar over it. A / D sets where it parts.',
  punch: 'The eye punch, over the round hole. A / D sets where the eye goes.',
  drift: 'The drift: it opens an eye that is through.',
};
const LAY_REMARK = { across: 'You lay the bar across the horn.', along: 'You lay the bar along the anvil.' } as const;

/** A blow struck through a tool. The forge works out what it does (`forge/hotWork.ts`). */
export interface ToolStroke {
  tool: Exclude<AnvilTool, 'hammer'>;
  atM: number;
  rollRad: number;
  /** Where the punch stands across the section, along the blow's own across. */
  acrossM: number;
  energyJ: number;
  energy01: number;
}

export const SUPPORT_REMARK = { unsupported: 'unsupported', propped: 'propped', slideOff: 'slide-off' } as const;
export const SUPPORT_REMARK_KEYS: ReadonlySet<string> = new Set(Object.values(SUPPORT_REMARK));

/**
 * The way out of a prop, in words (docs/16 A1). Lowering the tongs is named only when the tong end is up and
 * levelling alone lays the aim down: the right mouse button only tilts, and with a prop under the free end no tilt
 * in reach lays the middle down (the replay's sword).
 */
function wayOutWords({ way, levelFirst, squareFirst, onEdge }: WayOutAdvice, prop: Readonly<Prop> | null): string {
  const first = levelFirst ? 'level it (X), then ' : '';
  const end = !prop || prop.fromFreeEndM <= PROP_AT_END_M;
  // Off square, the first Q only squares the bar (review C1). X squares it as well, so a level needs no Q.
  const square = squareFirst ? 'square it (Q), ' : '';
  const turnFirst = levelFirst ? first : squareFirst ? 'square it (Q), then ' : '';
  switch (way) {
    case 'level': return 'lower them: X levels the bar, or hold the right mouse button and move the mouse toward you';
    case 'turnOver': return `${turnFirst}turn it over (Q twice) and it ${onEdge ? 'stands on its other edge' : 'lies flat'}`;
    // X squares the roll but keeps the edge up: only a quarter turn lays it down.
    case 'layFlat': return `${turnFirst}lay it flat (Q)`;
    case 'slideHeel': return `${first}hold D to slide the bar toward the heel until ${end ? 'the end' : 'that spot'} hangs past the face`;
    case 'otherEnd': return `${first}take the other end in the tongs (tap G)`;
    case 'dressEnd': return `dress it: ${square}strike ${end ? 'the end' : 'the high spot'} flat, turn it over (Q twice), strike it again`;
  }
}

/** A `lifted` blow over the face: what holds the bar up, and the way out. */
export function propRemark(advice: Readonly<WayOutAdvice>, prop: Readonly<Prop> | null): string {
  if (advice.way === 'level') return `The tongs hold the bar off the anvil there — ${wayOutWords(advice, prop)}.`;
  return `${propWords(prop)} holds the bar up off the face${onItsEdge(advice)} — ${wayOutWords(advice, prop)}.`;
}

/** A `hung` blow forged in the air beside the prop: the same advice, said less often (it still moves metal). */
export function hungRemark(advice: Readonly<WayOutAdvice>, prop: Readonly<Prop> | null): string {
  return `${propWords(prop)} holds the bar up${onItsEdge(advice)}, so this part is forged in the air — ${wayOutWords(advice, prop)}.`;
}

/** Names the edge when the bar stands on it (round 3 item 1): the way out may be to lay it down. */
const onItsEdge = (advice: Readonly<WayOutAdvice>): string => (advice.onEdge ? ' while the bar stands on its edge' : '');

/** A or D has slid the aim off everything under the bar (docs/16 U5). The horn is at −x, the heel at +x. */
export const SLIDE_OFF_REMARK = {
  heel: 'The bar is sliding off the face — A brings it back.',
  horn: 'The bar is sliding off the horn — D brings it back.',
} as const;

/** A set-down smaller than this is not worth a word (m): a dent turned down is driven back every other blow. */
export const SET_DOWN_SEEN_M = 0.002;
/** A blow that spent itself bending and moved the bar less than this (m) met steel too cold and too stout. */
export const SET_DOWN_STUCK_M = 0.001;

const SURFACE_WORD: Partial<Record<SupportKind, string>> = {
  face: 'face', nearEdge: 'face', farEdge: 'face', step: 'step', horn: 'horn',
};

/**
 * What a set-down did (playtest S1), in words for where it happened, or null when the blow set nothing down worth
 * saying. `station` is the one struck, `lengthM` the bar's length.
 */
export function setDownRemark(
  blow: Readonly<StrikeInput>,
  result: Readonly<StrikeResult>,
  station: number,
  lengthM: number,
): { text: string; key: string; everyS: number } | null {
  const bendJ = result.bendJ ?? 0, setDownM = result.setDownM ?? 0;
  if (!(bendJ > 0) || !blow.rest) return null;
  if (blow.bends && setDownM >= SET_DOWN_STUCK_M && SUPPORT_KINDS[blow.rest.support[station]!] === 'none') {
    return { text: 'It gives, and bends over the edge.', key: 'bends', everyS: 30 };
  }
  const from = blow.atM / lengthM;
  const part = from > 0.8 ? 'tip' : from < 0.2 ? 'tang end' : 'bar';
  const surface = SURFACE_WORD[SUPPORT_KINDS[blow.rest.support[station]!] ?? 'none'] ?? 'anvil';
  // Energy left over means the bar landed and the rest of the blow went on to forge it. Landing has its own key:
  // said a moment after "not there yet", it must not be swallowed by that remark's cooldown.
  const landed = bendJ < blow.energyJ;
  if (landed) {
    return setDownM >= SET_DOWN_SEEN_M
      ? { text: `The blow sets the ${part} down onto the ${surface}.`, key: 'setdown', everyS: 12 }
      : null;
  }
  if (setDownM < SET_DOWN_STUCK_M) {
    return { text: 'Too cold and too stout to bend — the blow only springs it.', key: 'stout', everyS: 8 };
  }
  return { text: `The blow bends the ${part} down toward the ${surface} — not there yet.`, key: 'setdown-part', everyS: 6 };
}

/** How fast and how far each hand moves the bar. Shift moves everything at a quarter of the speed. */
export const HANDLING = {
  /** A / D: toward the horn or the heel (m/s). */
  slideXMps: 0.25,
  /** W / S: away or toward the smith (m/s). */
  slideZMps: 0.12,
  /** RMB + mouse ↕: tilt per pixel (rad). Moving the mouse away raises the tong end. */
  tiltRadPerPx: 0.0015,
  /** Z + mouse ↔: hammer angle per pixel (rad). */
  hammerRadPerPx: 0.004,
  /** One wheel notch of roll (rad). */
  rollRadPerNotch: Math.PI / 18,
  /** G + mouse ↔: tongs along the bar per pixel (m). */
  biteMPerPx: 0.0005,
  /** G released after less mouse travel than this (px) is a tap: take the other end. */
  tapPx: 4,
  fine: 0.25,
} as const;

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
  /** Where the tongs hold the bar over the anvil. Its height comes from the contact solver. */
  pose: BarPose;
  /** Base game: the tool the blow goes through. */
  tool: AnvilTool;
  /** G is held: mouse travel so far (px), to tell a tap from a slide. */
  /** G held: mouse travel so far, and the travel along the bar not yet applied (until it is not a tap). */
  regrip: { travelPx: number; pendingAlongPx: number } | null;
  /** V is held: sighting down the bar. */
  sighting: boolean;
  /** The cut being edited, or null. */
  cut: CutSettings | null;
  /** The cut begun on the hardy: where from the tang (m) and how deep. It goes with the bar to the fire and back. */
  kerf: { atM: number; depthM: number } | null;
  /** Energy of the last blow that landed (J); 0 after a cut, a blow that only knocked the bar, or fresh stock. */
  lastHit: number;
  /**
   * Q and X pressed while the hammer was coming down, in order. The bar holds still from release to impact, and a
   * key's press lasts one frame, so they wait here and turn the bar right after the blow lands.
   */
  queued: readonly RollTap[];
}

/** A tongs-hand key that turns the bar: Q (square, or a quarter turn) or X (square and level). */
type RollTap = 'quarter' | 'level';

export interface AnvilIntents {
  /** E: lift the bar off the anvil. */
  take: boolean;
  /** C: start or cancel a cut. */
  cut: boolean;
  /** RMB went down this frame: cancels a cut. */
  cancel: boolean;
  /** R: the next die: face, peen across the bar, peen along it. */
  face: boolean;
  /** The highest of 1, 2 and 3 pressed this frame: power limit, or cut mode while cutting. */
  digit: 1 | 2 | 3 | null;
  /** Shift: fine control. */
  fine: boolean;
  /** Mouse movement this frame (px), in screen space. */
  dx: number;
  dy: number;
  /** Mouse movement this frame (px) along the anvil (+ toward the heel) and across it (+ toward the smith). */
  alongPx: number;
  acrossPx: number;
  /** D minus A, S minus W: -1..1 each. */
  slideX: number;
  slideZ: number;
  /** RMB is held: the mouse tilts the bar. */
  tilting: boolean;
  /** Z is held: the mouse angles the hammer. */
  angling: boolean;
  /** G is held. */
  regrip: boolean;
  /** V is held. */
  sight: boolean;
  /** Wheel travel this frame, in notches (fractions from a trackpad). */
  rollNotches: number;
  /** Q: square the bar, or turn it a quarter. */
  quarter: boolean;
  /** A whole wheel gesture this frame, for the cut editor's quarter turns. */
  turn: -1 | 0 | 1;
  /** X: level the bar and the hammer. */
  level: boolean;
  finish: boolean;
  /** H: the decorative grip on a finished piece. */
  decorate: boolean;
  guide: boolean;
  /** T and B, in a Journey: the next tool; across the horn, or along the anvil. */
  tool?: boolean;
  across?: boolean;
  /** LMB went down / came up this frame. */
  press: boolean;
  release: boolean;
}

export interface AnvilFacts {
  dtS: number;
  lengthM: number;
  shape: Readonly<BilletShape>;
  anvil: AnvilGeometry;
  grip: Readonly<Grip>;
  status: Readonly<PieceStatus>;
  guide: Pattern | null;
  /** Guides in the order P cycles through them. */
  guides: readonly Pattern[];
  /** Half the bar's width across at the aim (m), for the across aim. */
  aimHalfWidthM: number;
  /** Base game: bends, eyes and parting are on, and nothing is cut by a drawn line (docs/04 §8.3 to §8.5). */
  journey?: boolean;
  /** The tongs go up and down after the hammer by themselves: how high they are is not where the smith holds them. */
  tongsFollow?: boolean;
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
  /** The hammer came down on, or over, a tool. */
  stroke?: ToolStroke;
  camera: { anvilFocus: boolean; watchHearth: boolean };
}

const FOCUS = { anvilFocus: true, watchHearth: false };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const CUT_MODES: Record<1 | 2 | 3, CutMode> = { 1: 'Bevel', 2: 'Slope', 3: 'Trim' };
/** What R says as it hands over each die. */
export const DIE_REMARK: Record<HammerDie, string> = {
  face: "The hammer's face.",
  peenAcross: 'The cross-peen, across the bar: it draws.',
  peenAlong: 'The cross-peen, along the bar: it spreads.',
};
const END_REMARK = { tang: 'You take the tang end in the tongs.', tip: 'You take the tip end in the tongs.' } as const;
/** The same, when the tap also slid the bar toward the heel to lay the aim on the face (docs/18 U1). */
export const END_REMARK_SET_DOWN = {
  tang: 'You take the tang end in the tongs and set it back on the face.',
  tip: 'You take the tip end in the tongs and set it back on the face.',
} as const;
/**
 * The least slide onto the face: scanned in steps of `SLIDE_SCAN_M` (m) toward the heel, at most 75 solves over the
 * reach, then bisected within the step that finds the face, to about 0.01 mm.
 */
const SLIDE_SCAN_M = 0.01;
const SLIDE_BISECTIONS = 10;

export const newAnvil = (hammer: HammerState, hands: HandsState): AnvilState =>
  ({ hammer, hands, pose: { ...ANVIL_HOME }, tool: 'hammer', regrip: null, sighting: false, cut: null, kerf: null, lastHit: 0, queued: [] });

/** The cut on the hardy goes on when the bar lies this near its place on the edge again (m). */
const KERF_FOUND_M = 0.004;
/** The cut begun at `atM`, or null for an unmarked place. */
export const kerfUnder = (kerf: AnvilState['kerf'], atM: number): AnvilState['kerf'] =>
  (kerf && Math.abs(kerf.atM - atM) < KERF_FOUND_M ? kerf : null);

/** The cut after `removedM` of the bar fell from its tang end, which it is measured from; gone when it was in what fell. */
export const rebaseKerf = (kerf: AnvilState['kerf'], removedM: number): AnvilState['kerf'] =>
  (kerf && kerf.atM > removedM ? { ...kerf, atM: kerf.atM - removedM } : null);

/** Station `i` holding the point `atM` metres from the tang. */
export function stationAt(shape: Readonly<BilletShape>, atM: number): number {
  let end = 0;
  for (let i = 0; i < shape.ds.length; i++) {
    end += shape.ds[i]!;
    if (atM <= end) return i;
  }
  return shape.ds.length - 1;
}

/**
 * The roll a blow or cut sees in the section's own (u, v) frame. Turned end for end, the same roll shows the
 * bar's other side, so for the tip grip it is mirrored.
 */
export const materialRoll = (grip: Readonly<Grip>, rollRad: number): number => (grip.end === 'tip' ? -rollRad : rollRad);

/**
 * G released this frame after less travel than a tap: take the other end. Resolved before anything else reads the
 * grip, so a key pressed in the same frame (G then C) sees the new end (docs/16 U2). Not while the hammer is
 * coming down: from release to impact the bar stays as shown.
 */
function resolveTap(state: AnvilState, intents: AnvilIntents, grip: Readonly<Grip>): { state: AnvilState; grip: Readonly<Grip>; effects: StationEffect[] } {
  if (intents.regrip || !state.regrip || state.hammer.phase === 'down') return { state, grip, effects: [] };
  if (!(state.regrip.travelPx < HANDLING.tapPx)) return { state: { ...state, regrip: null }, grip, effects: [] };
  const other = otherEnd(grip);
  return {
    state: { ...state, regrip: null },
    grip: other,
    effects: [{ type: 'grip', grip: other }, { type: 'remark', text: END_REMARK[other.end] }],
  };
}

/** One frame at the anvil. */
export function stepAnvil(state: AnvilState, intents: AnvilIntents, facts: AnvilFacts): AnvilStep {
  if (intents.take) {
    return {
      state: { ...state, cut: null, regrip: null, sighting: false, queued: [] },
      effects: [{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }],
      cut: 'keep',
      camera: { anvilFocus: false, watchHearth: false },
    };
  }
  // A cut past the bar's end was in what broke off.
  if (state.kerf && state.kerf.atM >= facts.lengthM) state = { ...state, kerf: null };
  let tap = resolveTap(state, intents, facts.grip);
  const done = (next: AnvilState, effects: StationEffect[] = [], cut: AnvilStep['cut'] = 'keep'): AnvilStep =>
    ({ state: next, effects: [...tap.effects, ...effects], cut, camera: FOCUS });
  const heldBefore = facts.grip;
  state = tap.state;
  if (tap.grip !== heldBefore) {
    facts = { ...facts, grip: tap.grip };
    state = { ...state, hammer: moveAim(state.hammer, 0, facts.lengthM, tap.grip) };
    // The aim stays on the same metal, now by the jaws: over the step at the home pose (docs/18 U1). Set it on the face.
    const ctx: PoseContext = { shape: facts.shape, grip: tap.grip, rollRad: state.hands.rollRad, anvil: facts.anvil, overFace: facts.journey };
    // Tongs that follow the hammer are looked at level: they come down again as soon as the aim is on the face.
    const pose = facts.tongsFollow ? { ...state.pose, tiltRad: 0 } : state.pose;
    const onFace = slideOntoFace(ctx, pose, stationAt(facts.shape, state.hammer.aimM));
    if (onFace) {
      state = { ...state, pose: onFace };
      const said: StationEffect = { type: 'remark', text: END_REMARK_SET_DOWN[tap.grip.end] };
      tap = { ...tap, effects: tap.effects.map((e) => (e.type === 'remark' ? said : e)) };
    }
  }

  if (facts.journey && intents.cut) return done(state, [{ type: 'remark', text: NO_LINE_CUT }]);
  if (state.cut && (intents.cut || intents.cancel)) return done({ ...state, cut: null });
  if (!state.cut && intents.cut && state.hammer.phase === 'ready' && facts.grip.end === 'tip') {
    // M1: cuts work from the tang end (Trim keeps the held part, Slope and Bevel taper toward the tip). Cutting
    // from either end waits for the saw.
    return done(state, [{ type: 'remark', text: CUT_NEEDS_TANG }]);
  }
  if (state.cut || (intents.cut && state.hammer.phase === 'ready')) {
    const edited = editCut(state, intents, facts);
    return { ...edited, effects: [...tap.effects, ...edited.effects] };
  }
  if (state.hammer.phase === 'ready' && intents.finish) {
    const finished = !facts.status.finished;
    return done(state, [
      { type: 'status', patch: { finished } },
      { type: 'remark', text: finished ? 'Finished. Keep shaping or press H to change the grip.' : 'Finish removed. Your shape is unchanged.' },
    ]);
  }

  const effects: StationEffect[] = [];
  if (facts.status.finished && intents.decorate) {
    const decorativeGrip = !facts.status.decorativeGrip;
    effects.push(
      { type: 'status', patch: { decorativeGrip } },
      { type: 'remark', text: decorativeGrip ? 'Wood and brass grip.' : 'Bare metal.' },
    );
  }
  let { hammer, hands, pose, regrip, lastHit, queued, tool } = state;
  let grip: Readonly<Grip> = facts.grip;
  const sighting = intents.sight;
  // Q and X this frame, after any pressed during the last downswing, in the order they came (Q before X in a frame).
  const taps: RollTap[] = [...queued];
  if (intents.quarter) taps.push('quarter');
  if (intents.level) taps.push('level');
  // P shows or swaps the guide even mid-swing: a guide never changes a blow (round 3b).
  if (intents.guide) {
    const { guides, guide } = facts;
    const next = facts.journey && intents.fine ? lastGuide(guides, guide) : nextGuide(guides, guide);
    effects.push({ type: 'guide', guide: next }, { type: 'remark', text: guideRemark(guides, next) });
  }
  // From release through impact the bar, the roll and the aim stay as they are: the blow lands where it was shown.
  // A Q or X pressed then is kept for after the blow rather than lost with its one-frame press.
  if (hammer.phase === 'down') queued = taps;
  else {
    queued = [];
    const fine = intents.fine ? HANDLING.fine : 1;
    const mouseFree = !intents.tilting && !intents.angling && !intents.regrip;

    // The hammer hand: aim, face, angle.
    if (mouseFree) {
      const along = intents.alongPx * AIM_M_PER_PX * fine * (grip.end === 'tang' ? 1 : -1);
      hammer = moveAim(hammer, along, facts.lengthM, grip);
      hammer = moveAcross(hammer, intents.acrossPx * AIM_M_PER_PX * fine, facts.aimHalfWidthM);
    } else hammer = moveAcross(hammer, 0, facts.aimHalfWidthM);
    if (intents.angling) hammer = tiltHammer(hammer, intents.dx * HANDLING.hammerRadPerPx * fine);
    if (intents.face) {
      hammer = cycleDie(hammer);
      effects.push({ type: 'remark', text: DIE_REMARK[hammerDie(hammer)] });
    }
    if (intents.digit) hammer = { ...hammer, limit01: POWER_CAPS[intents.digit] };

    // The tongs hand: grip, roll, slide, push, tilt.
    if (intents.regrip) {
      const travel = (regrip?.travelPx ?? 0) + Math.abs(intents.dx) + Math.abs(intents.dy);
      // Travel before the gesture stops being a tap is kept and applied when it does, so the same drag slides the
      // bite the same distance however the frames split it.
      const along = (regrip?.pendingAlongPx ?? 0) + intents.alongPx * fine;
      let pending = along;
      if (travel >= HANDLING.tapPx) {
        pending = 0;
        const fromEndM = clamp(grip.fromEndM + along * HANDLING.biteMPerPx, 0, maxBiteM(facts.lengthM));
        if (fromEndM !== grip.fromEndM) {
          grip = { ...grip, fromEndM };
          effects.push({ type: 'grip', grip });
        }
      }
      regrip = { travelPx: travel, pendingAlongPx: pending };
    }
    // (A released G was resolved first, by `resolveTap`.)
    if (grip !== facts.grip) hammer = moveAim(hammer, 0, facts.lengthM, grip);

    hands = rollBy(hands, intents.rollNotches * HANDLING.rollRadPerNotch);
    let tilt = intents.tilting ? -intents.dy * HANDLING.tiltRadPerPx * fine : 0;
    for (const tap of taps) {
      if (tap === 'quarter') hands = snapQuarter(hands);
      else {
        hands = squareUp(hands);
        hammer = { ...hammer, tiltRad: 0 };
        tilt = -pose.tiltRad;
      }
    }
    if (facts.journey && (intents.tool || intents.across)) {
      const reach = fromHeld(grip, facts.lengthM, hammer.aimM);
      if (intents.tool) {
        tool = ANVIL_TOOLS[(ANVIL_TOOLS.indexOf(tool) + 1) % ANVIL_TOOLS.length]!;
        // The spot under the aim comes over the tool's hole, so the smith aims first and then takes the tool.
        const hole = holeOf(tool, facts.anvil);
        pose = hole === null ? { ...ANVIL_HOME } : { x: clamp(hole - reach, -0.8, 0.12), z: 0, tiltRad: 0 };
        hammer = { ...hammer, acrossM: 0, tiltRad: 0 };
      } else {
        // Its end hangs over the far side, the spot under the aim just past the crown.
        tool = 'hammer';
        pose = pose.across ? { ...ANVIL_HOME } : { ...HORN_HOME, z: clamp(reach - 0.05, 0.03, 0.55) };
      }
      effects.push({ type: 'remark', text: intents.tool ? TOOL_REMARK[tool] : LAY_REMARK[pose.across ? 'across' : 'along'] });
    }
    const delta: BarPose = {
      x: intents.slideX * HANDLING.slideXMps * fine * facts.dtS,
      z: intents.slideZ * HANDLING.slideZMps * fine * facts.dtS,
      tiltRad: tilt,
    };
    if (delta.x !== 0 || delta.z !== 0 || delta.tiltRad !== 0) {
      const ctx: PoseContext = { shape: facts.shape, grip, rollRad: hands.rollRad, anvil: facts.anvil, overFace: facts.journey };
      const from = pose;
      pose = resolvePose(pose, delta, ctx);
      if (tool === 'hammer' && !pose.across && pose.x !== from.x && slidOff(ctx, from, pose, stationAt(facts.shape, hammer.aimM))) {
        // Slid along off everything under the aim, and still off after the push across: A or D brings it back.
        effects.push({
          type: 'remark', key: SUPPORT_REMARK.slideOff, everyS: 8, text: SLIDE_OFF_REMARK[pose.x > from.x ? 'heel' : 'horn'],
        });
      }
    }

    const hole = holeOf(tool, facts.anvil);
    if (hole !== null) {
      // The tool stands where it stands: sliding the bar is what moves the spot.
      const at = fromHeld(grip, facts.lengthM, metalAtReach(facts.shape, grip, hole - pose.x));
      hammer = moveAim({ ...hammer, aimM: at }, 0, facts.lengthM, grip);
    }
    if (intents.press) hammer = startWindUp(hammer);
    if (intents.release) hammer = release(hammer);
  }

  const swung = tickHammer(hammer, facts.dtS, true);
  hammer = swung.state;
  if (swung.impact && facts.hasSnapshot && tool !== 'hammer') {
    const { energyJ, energy01 } = swung.impact;
    lastHit = energyJ;
    const stroke: ToolStroke = {
      tool, atM: hammer.aimM, rollRad: materialRoll(grip, hands.rollRad), acrossM: grip.end === 'tip' ? -hammer.acrossM : hammer.acrossM, energyJ, energy01,
    };
    return { ...done({ ...state, hammer, hands, pose, tool, regrip, sighting, lastHit, queued }, effects), stroke };
  }
  if (swung.impact && facts.hasSnapshot) {
    const contact = solveContact(facts.shape, grip, pose, hands.rollRad, facts.anvil);
    const at = stationAt(facts.shape, hammer.aimM);
    const support = strikeSupport(facts.shape, grip, pose, contact, at);
    const edge = facts.journey && support === 'air' ? lastRestToHand(contact, grip, at) : -1;
    const supported = strikeMovesMetal(support) || edge >= 0;
    // The blow reaches the forge wherever it can forge the bar or set it down onto the anvil (contact.ts), with
    // what the bar rests on as the lower die. Elsewhere it lands with no energy: the tongs or the tilt hold the
    // bar up, or there is nothing under it (bending round an edge is M3).
    const energyJ = supported ? swung.impact.energyJ : 0;
    lastHit = energyJ;
    const blow = blowOn(facts, { grip, pose, rollRad: hands.rollRad }, supported ? contact : null, hammer, energyJ);
    effects.push({ type: 'strike', blow, energy01: swung.impact.energy01 });
    // What holds the bar up and the way out (docs/16 A1): said only for a dead blow, or a hung one forged in the air
    // beside its prop. A Q or X pressed in the downswing turns the bar on the next frame, so the words are for the
    // bar as those keys leave it, and none if that bar is on the anvil (round 3b): "lay it flat (Q)" said of a bar
    // the queue is about to lay flat sent the player's next Q on to the other edge.
    if (!supported || hungInAir(support, contact, at)) {
      const remark = queued.length
        ? remarkAfterTaps(facts, grip, hands, pose, queued, at)
        : supportRemark(facts, { grip, pose, rollRad: hands.rollRad }, hands.rollTargetRad, at, contact);
      if (remark) effects.push(remark);
    }
  }
  return done({ ...state, hammer, hands, pose, tool, regrip, sighting, lastHit, queued }, effects);
}

/** The hammer as it comes down: where along and across the bar, and with which face. */
export type Swing = Pick<HammerState, 'aimM' | 'acrossM' | 'kind' | 'yawRad'>;

/**
 * The blow a swing makes on the bar as it is held, resting as `contact` says. The anvil strikes this blow and the advice
 * line tries it (`core/stations/coach.ts`): built in one place, so the line cannot promise another blow than the one that
 * lands. In a Journey the bar can bend under it. With no contact the forge takes the bar as carried wherever the hammer
 * falls: a blow that reaches no anvil comes with no energy, and the line only ranks its spots by such blows.
 */
export function blowOn(
  { shape, anvil, journey }: Readonly<Pick<AnvilFacts, 'shape' | 'anvil' | 'journey'>>, { grip, pose, rollRad }: Readonly<Stance>,
  contact: Readonly<BarContact> | null, swing: Readonly<Swing>, energyJ: number,
): StrikeInput {
  // The die's yaw always goes with the blow, so the forge spreads the metal by the contact patch (strike v2 B).
  const die: NonNullable<StrikeInput['die']> = { yawRad: swing.yawRad };
  const blow: StrikeInput = { atM: swing.aimM, rollRad: materialRoll(grip, rollRad), energyJ, hammer: swing.kind, die };
  if (!contact) return blow;
  const rest = blow.rest = strikeRest(contact, grip);
  if (!journey) return blow;
  blow.bends = true;
  die.acrossM = swing.acrossM;
  // What the bend follows: the horn's round where it lies on the horn, else the anvil's edge.
  const last = pose.across ? lastRestToHand(contact, grip, stationAt(shape, swing.aimM)) : -1;
  const radiusM = last >= 0 && supportKind(contact.support[last]!) === 'horn' ? hornRadiusAt(anvil, pose.x) : undefined;
  if (radiusM !== undefined) rest.radiusM = radiusM;
  return blow;
}

/** Where on the anvil's length a tool stands (m), or null for the hammer alone. The eye tools work over the pritchel hole. */
export const holeOf = (tool: AnvilTool, anvil: AnvilGeometry): number | null =>
  tool === 'hammer' ? null : tool === 'hardy' ? anvil.hardy.x : anvil.pritchel.x;

/** The last station resting on the anvil between the hand and station `at`, or -1: over it a bar hanging in the air can bend. */
export function lastRestToHand(contact: Readonly<BarContact>, grip: Readonly<Grip>, at: number): number {
  const step = grip.end === 'tang' ? -1 : 1;
  for (let i = at + step; i >= 0 && i < contact.contact01.length; i += step) if (contact.contact01[i]! > 0) return i;
  return -1;
}

/** The same for a bar laid across the horn: B is the way out. */
const ACROSS_REMARK = {
  lifted: 'That part hangs between the tongs and the horn. Aim past the horn, or B lays the bar along the anvil.',
  air: 'Nothing under the bar there. B lays it along the anvil.',
} as const;

/** A hung station hovering past the reach of a full blow: it is forged in the air. */
export const hungInAir = (support: StrikeSupport, contact: Readonly<BarContact>, at: number): boolean =>
  support === 'hung' && contact.clearanceM[at]! > REACH_FULL_M;

/** What keeps the aim off the anvil, in words with the way out, and where that way leads. */
export interface OffAnvil {
  words: string;
  way: WayOut | SlideKey | 'along' | null;
  /** The bar once the way out is taken; null where the words name none that can be tried. */
  to: Stance | null;
}

/**
 * Why the blow at station `at` moves no metal, or forges it in the air beside what holds the bar up; null when it does
 * neither. The dead blow's remark and the advice line both say these words (docs/18 U14), so the two never disagree.
 * `contact` is the bar resting as `held`, at the roll it is shown and struck at; `rollTargetRad` is the one the hand asks
 * for. Over the face with a prop holding the bar up, the way out is the solver's (`wayOut`, up to five solves into its
 * own contact; `contact` is left); elsewhere it needs no solve.
 */
export function offAnvil(
  shape: Readonly<BilletShape>, held: Readonly<Stance>, rollTargetRad: number, anvil: AnvilGeometry, at: number,
  contact: Readonly<BarContact>,
): OffAnvil | null {
  const { grip, pose, rollRad } = held;
  const support = strikeSupport(shape, grip, pose, contact, at);
  const dead = !strikeMovesMetal(support);
  if (!dead && (pose.across || !hungInAir(support, contact, at))) return null;
  if (support === 'none') return { words: UNSUPPORTED_REMARK.none, way: null, to: null };
  if (support === 'tilted') {
    return { words: UNSUPPORTED_REMARK.tilted, way: 'level', to: { grip, pose: { ...pose, tiltRad: 0 }, rollRad: squareRoll(rollTargetRad) } };
  }
  // The ways out below are for a bar along the anvil.
  if (pose.across) return { words: ACROSS_REMARK[support === 'lifted' ? 'lifted' : 'air'], way: 'along', to: { grip, pose: ANVIL_HOME, rollRad } };
  // Lowering the tongs lays a lifted part down only onto the face it rests on. Over the step or the horn, which lie
  // below the face, no tilt in reach does (at the home pose the tang side hangs 35 mm over the step, still 27.9 mm at
  // the lowest tilt): the way out is a slide.
  const surface = SURFACE_WORD[supportKind(contact.support[at]!)];
  const below = support === 'lifted' && surface && surface !== 'face';
  if (below || support === 'air') {
    const slide = slideToFace(shape, held, anvil, at);
    const words = below ? `That part hangs over the ${surface}, below the face — slide the bar toward the heel (D) to lay it on the face.`
      : slide ? slideBackRemark(slide.key) : UNSUPPORTED_REMARK.air;
    return { words, way: slide?.key ?? null, to: slide?.to ?? null };
  }
  const advice = wayOut(shape, grip, pose, rollRad, anvil, at, rollTargetRad), prop = propOf(shape, grip, contact, at);
  return { words: (dead ? propRemark : hungRemark)(advice, prop), way: advice.way, to: advice.to };
}

/** The remark about what keeps the aim at station `at` off the anvil; null when nothing does. */
function supportRemark(
  facts: AnvilFacts, held: Readonly<Stance>, rollTargetRad: number, at: number, contact: Readonly<BarContact>,
): StationEffect | null {
  const off = offAnvil(facts.shape, held, rollTargetRad, facts.anvil, at, contact);
  if (!off) return null;
  return strikeMovesMetal(strikeSupport(facts.shape, held.grip, held.pose, contact, at))
    ? { type: 'remark', key: SUPPORT_REMARK.propped, everyS: 12, text: off.words }
    : { type: 'remark', key: SUPPORT_REMARK.unsupported, everyS: 6, text: off.words };
}

/**
 * The support remark for the bar as the Q and X waiting in `taps` will leave it: turned and squared at the roll they
 * ask for, the tilt levelled by an X. Null when that bar puts the aim on the anvil.
 */
function remarkAfterTaps(
  facts: AnvilFacts, grip: Readonly<Grip>, hands: Readonly<HandsState>, pose: Readonly<BarPose>, taps: readonly RollTap[],
  at: number,
): StationEffect | null {
  let next: Readonly<HandsState> = hands, turned: Readonly<BarPose> = pose;
  for (const tap of taps) {
    if (tap === 'quarter') next = snapQuarter(next);
    else {
      next = squareUp(next);
      turned = { ...turned, tiltRad: 0 };
    }
  }
  const roll = next.rollTargetRad;
  const contact = solveContact(facts.shape, grip, turned, roll, facts.anvil, tapTrial);
  const support = strikeSupport(facts.shape, grip, turned, contact, at);
  return onAnvil(support) ? null : supportRemark(facts, { grip, pose: turned, rollRad: roll }, roll, at, contact);
}
const tapTrial = newContact();

/**
 * The slide along the anvil, from `from` to `to`, took the aim at station `at` off everything under it. Judged on
 * the move along alone (`resolvePose` moves x first, so that pose is `{ ...from, x: to.x }`): a push across with W
 * or S that takes the bar off the face's side is not A or D's doing (review C4). The final pose must be off too.
 */
function slidOff(ctx: Readonly<PoseContext>, from: Readonly<BarPose>, to: Readonly<BarPose>, at: number): boolean {
  const off = (pose: Readonly<BarPose>) => {
    const support = strikeSupport(ctx.shape, ctx.grip, pose, solveContact(ctx.shape, ctx.grip, pose, ctx.rollRad, ctx.anvil, slideTrial), at);
    return support === 'air' || support === 'none';
  };
  const along: BarPose = { ...from, x: to.x };
  // Usually the aim is still on something after the slide, and one solve settles it.
  if (!off(along) || off(from)) return false;
  return (along.z === to.z && along.tiltRad === to.tiltRad) || off(to);
}
const slideTrial = newContact();

/**
 * After G takes the other end (docs/18 U1): the aim keeps to the same metal, so it often lands by the jaws, and at the
 * home pose that stretch hangs over the step, 35 mm below the face. When the aim at station `at` is dead over the step
 * or the horn, the pose slid toward the heel by the least amount that lays the aim ON THE FACE (`onTheFace`: resting
 * there, not proud of it, and not on the horn or the step, which the remark would misname: docs/18 review). Where the
 * aim lies on the face is an interval of x, not a half-line: slid far enough, a station far from the jaws passes the
 * heel. So the first x on the face is found by a scan in `SLIDE_SCAN_M` steps from `pose.x` toward the heel end of
 * the reach, then bisected within the step before it, and the resolved pose checked again. Null when the aim is not
 * dead there, or no slide in reach lays it on the face: G then keeps its plain remark and the advice line gives the
 * way out (U14). A prop over the face is left to the remark's way out (`wayOut`, whose `otherEnd` this never undoes:
 * it acts only where the aim is over the step or the horn).
 */
function slideOntoFace(ctx: Readonly<PoseContext>, pose: Readonly<BarPose>, at: number): BarPose | null {
  const solve = (x: number) => {
    const p = { ...pose, x };
    const contact = solveContact(ctx.shape, ctx.grip, p, ctx.rollRad, ctx.anvil, slideTrial);
    return { support: strikeSupport(ctx.shape, ctx.grip, p, contact, at), kind: supportKind(contact.support[at]!) };
  };
  const here = solve(pose.x);
  if (strikeMovesMetal(here.support) || (here.kind !== 'step' && here.kind !== 'horn')) return null;
  const end = REACH.x[1];
  let lo = pose.x, hi = NaN;
  for (let step = pose.x + SLIDE_SCAN_M; ; step += SLIDE_SCAN_M) {
    const x = Math.min(step, end);
    if (onTheFace(solve(x))) {
      hi = x;
      break;
    }
    lo = x;
    if (x >= end) return null;
  }
  for (let n = 0; n < SLIDE_BISECTIONS; n++) {
    const mid = (lo + hi) / 2;
    if (onTheFace(solve(mid))) hi = mid;
    else lo = mid;
  }
  const slid = resolvePose(pose, { x: hi - pose.x, z: 0, tiltRad: 0 }, ctx);
  return slid.x > pose.x && onTheFace(solve(slid.x)) ? slid : null;
}

/** The aim rests on the face itself (its flat or its rounded edges), not proud of it and not on the horn or the step. */
const onTheFace = ({ support, kind }: { support: StrikeSupport; kind: SupportKind }): boolean =>
  (support === 'touching' || support === 'bridged') && (kind === 'face' || kind === 'nearEdge' || kind === 'farEdge');

function editCut(state: AnvilState, intents: AnvilIntents, facts: AnvilFacts): AnvilStep {
  const { cut } = state;
  const mode = intents.digit ? CUT_MODES[intents.digit] : cut?.mode ?? 'Bevel';
  const depth = clamp((cut?.depth ?? .5) - intents.dy * (intents.fine ? .00075 : .003), .05, .975);
  const turn = intents.quarter ? 1 : intents.turn;
  // A cut works on a square bar: square it as the cut starts, then turn by quarters.
  const squared = cut ? state.hands : squareUp(state.hands);
  const hands = turn ? turnBar(squared, turn) : squared;
  const along = intents.dx * AIM_M_PER_PX * (intents.fine ? .25 : 1) * (facts.grip.end === 'tang' ? 1 : -1);
  const hammer = moveAim(state.hammer, along, facts.lengthM, facts.grip);
  const edited = { ...state, hammer, hands, regrip: null, sighting: false, cut: { mode, depth } };
  const step = (next: AnvilState, effects: StationEffect[], action: AnvilStep['cut']): AnvilStep =>
    ({ state: next, effects, cut: action, camera: FOCUS });

  if (!cut || mode !== cut.mode || intents.dx !== 0 || turn !== 0 || depth !== cut.depth) {
    return step(edited, cut ? [] : [{ type: 'remark', text: '' }], 'plan');
  }
  // Never apply a different plan from the one on screen.
  const { plan } = facts;
  if (!plan || !intents.press || !facts.hasSnapshot) return step(edited, [], 'keep');
  if (plan.blocked) return step(edited, [{ type: 'remark', text: plan.blocked }], 'keep');
  if (!rollSettled(hands)) return step(edited, [], 'keep');
  // The store slides the tongs back if the shorter bar holds less of a bite (WorkpieceStore.remove).
  return step(
    { ...edited, hammer: moveAim(hammer, 0, plan.lengthAfterM, facts.grip), cut: null, lastHit: 0 },
    [{ type: 'remark', text: `${mode} · ${(plan.removed * 1e6).toFixed(2)} cm³ removed` }],
    'apply',
  );
}

/** From release to impact the shown roll holds still, so the blow lands at the roll the player released at. */
export const holdsRoll = (state: Readonly<AnvilState>): boolean => state.hammer.phase === 'down';

/** Leaving the anvil, losing focus or taking fresh stock: nothing half-done may fire later. */
export const releaseAnvil = (state: AnvilState): AnvilState =>
  ({ ...state, hammer: lowerHammer(state.hammer), cut: null, regrip: null, sighting: false, queued: [] });
