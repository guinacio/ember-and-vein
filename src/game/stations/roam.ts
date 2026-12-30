/**
 * Roam: walking the smithy with the piece in the tongs or set down. E uses the rack, hearth, tub, oil pot, temper
 * plate, magnet and anvil (Shift+E lays the piece into a quench flat), Q at the rack swaps unworked stock for the
 * other grade, LMB works the bellows, and I turns a held piece over in the hand. Pure rule: no DOM, no three.js.
 */
import type { StationEffect } from '../../contracts/station';
import type { WalkSpace } from '../../contracts/place';
import type { FloorBox, InteractableId } from '../../contracts/world';
import type { Grip, PieceLocation, SteelGrade } from '../../contracts/workpiece';
import { floorBoxes, stepPlayer } from '../movement';
import { freeSpan } from '../grip';
import { hardOffRemark, plateRemark, type PlateReading } from '../temper';
import { FOCUS_STATION, QUENCHES, use } from '../session';

export const LOOK_RAD_PER_PX = 0.0022;
export const MAX_PITCH = 1.45;

export interface PlayerPose {
  x: number;
  /** The floor under them (m). Absent: 0, the smithy's. */
  y?: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface RoamState {
  player: PlayerPose;
  /** The hand is on the bellows lever. Latched by a press, held while LMB stays down. */
  pumping: boolean;
}

export interface RoamIntents {
  inspect: boolean;
  use: boolean;
  /** Mouse movement this frame (px). */
  lookDx: number;
  lookDy: number;
  /** -1..1 each. */
  forward: number;
  strafe: number;
  pumpHeld: boolean;
  pumpPressed: boolean;
  /** Shift: lean in to watch the coals; with E at the tub or the oil, lay the piece in flat. */
  lookCloser: boolean;
  /** M5. Q: at the rack, swap unworked stock for the other grade. */
  swapStock?: boolean;
}

export interface RoamFacts {
  dtS: number;
  location: PieceLocation;
  lit: boolean;
  /** What the reticle rested on at the end of the previous frame. */
  target: InteractableId | null;
  colliders: readonly FloorBox[];
  walkBounds: FloorBox;
  /** Base game: the floor of a Journey, in place of the room's boxes. */
  walk?: WalkSpace;
  /** M5: the piece's grade (default mild) and whether it has been struck or cut (default false). */
  steel?: SteelGrade;
  worked?: boolean;
  /** M5: how hard the magnet pulls on the free end of the piece, 0..1 (default 1, a cold bar). */
  magnetPull01?: number;
  /** M5: the same behind the tip, over the outer 30 % (default: as the tip). */
  magnetBodyPull01?: number;
  /** H1: the bar was drawn back in the coals for its last heat (default false). */
  drawnBack?: boolean;
  /** R4: the temper plate under the piece, when it lies there. */
  temper?: PlateReading;
}

/** How often the scaled-over reminder may repeat while the bar sits on a warm plate. */
export const SCALED_REMARK_EVERY_S = 25;
/** docs/18 Q3: the hardened-metal-off-the-plate note is said once a placing, more or less: a minute between. */
export const HARD_OFF_REMARK_EVERY_S = 60;

export const STEEL_NAMES: Record<SteelGrade, string> = { mild: 'mild steel', highCarbon: 'high-carbon steel' };
const OTHER_GRADE: Record<SteelGrade, SteelGrade> = { mild: 'highCarbon', highCarbon: 'mild' };

/** The body behind the tip: the outer 30 % of the bar by station index, the span the magnet used to average. */
const BODY_SPAN01 = 0.3;
/** The spot the magnet really touches: the outer 3 cm of the free end, never fewer than three stations. */
export const TIP_SPAN_M = 0.03;
export const TIP_MIN_STATIONS = 3;

/** How hard the magnet pulls at the tip it touches and on the body behind it, each 0..1. */
export interface MagnetReading {
  tip01: number;
  body01: number;
}

/**
 * The mean ferromagnetic fraction over the outer 3 cm of the free end (by the stations' lengths, at least three
 * stations) and over the free 30 % behind and including it. `ds` is the shape's station lengths.
 */
export function freeEndPull(magnetic01: ArrayLike<number>, ds: ArrayLike<number>, grip: Readonly<Grip>): MagnetReading {
  const n = magnetic01.length;
  const atTip = grip.end === 'tang';
  let sum = 0, count = 0, span = 0;
  for (let k = 0; k < n && (count < TIP_MIN_STATIONS || span < TIP_SPAN_M); k++) {
    const i = atTip ? n - 1 - k : k;
    sum += magnetic01[i]!;
    span += ds[i] ?? 0;
    count++;
  }
  const { from01, to01 } = freeSpan(grip, 1 - BODY_SPAN01);
  const first = Math.min(n - 1, Math.floor(from01 * n));
  const last = Math.max(first, Math.ceil(to01 * n) - 1);
  let body = 0;
  for (let i = first; i <= last; i++) body += magnetic01[i]!;
  return { tip01: sum / count, body01: body / (last - first + 1) };
}

/**
 * What the smith learns from the magnet, in words (the hardening cue, docs/13 §4). The tip is where it touches; a
 * slack tip with a body that still snaps means the heat has not reached further up the bar yet. When the bar was
 * drawn back in the coals for its last heat, that is why (replay fix H1).
 */
export function magnetRemark(tip01: number, body01 = tip01, drawnBack = false): string {
  if (tip01 >= 0.6) return 'The magnet snaps to the steel.';
  if (tip01 >= 0.15) return 'A weak pull. Nearly there.';
  if (body01 >= 0.6) {
    return `The tip lets go; further up the magnet still snaps. Heat the rest${drawnBack ? ' — push it deeper in the coals.' : '.'}`;
  }
  return 'The magnet hangs slack. No pull at all.';
}

/** Stock on the rack can be swapped for the other grade while it is still unworked. */
export function canSwapStock(facts: Pick<RoamFacts, 'location' | 'target' | 'worked'>): boolean {
  return facts.location === 'rack' && facts.target === 'rack' && facts.worked !== true;
}

export interface RoamStep {
  state: RoamState;
  effects: StationEffect[];
  walkSpeed: number;
  camera: { anvilFocus: boolean; watchHearth: boolean };
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** How far off the plate the smith may look (rad) and stand (m, over the floor) and still lean over it. */
const LEAN = { offRad: 0.6, withinM: 1.7 } as const;

/**
 * Round 6 F3: whether the smith's head is turned to something at (x, z). It goes by the smith, not by the eye, which is
 * over the plate while they lean: looking or walking away stands them up again.
 */
export function leansTo(player: Readonly<PlayerPose>, x: number, z: number): boolean {
  const dx = x - player.x, dz = z - player.z;
  const off = Math.atan2(-dx, -dz) - player.yaw;
  return Math.hypot(dx, dz) < LEAN.withinM && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < LEAN.offRad;
}

/** One frame of looking round and walking, the same in every place. */
export function lookAndWalk(
  from: Readonly<PlayerPose>,
  intents: Pick<RoamIntents, 'lookDx' | 'lookDy' | 'forward' | 'strafe'>,
  dtS: number,
  walk: WalkSpace,
): { player: Required<PlayerPose>; speed: number; crouching: boolean } {
  const yaw = from.yaw - intents.lookDx * LOOK_RAD_PER_PX;
  const pitch = clamp(from.pitch - intents.lookDy * LOOK_RAD_PER_PX, -MAX_PITCH, MAX_PITCH);
  const { x, y, z, speed, crouching } = stepPlayer({ x: from.x, y: from.y ?? 0, z: from.z }, yaw, intents, dtS, walk);
  return { player: { x, y, z, yaw, pitch }, speed, crouching };
}

/** One frame of walking the smithy. */
export function stepRoam(state: RoamState, intents: RoamIntents, facts: RoamFacts): RoamStep {
  const still = (next: RoamState, effects: StationEffect[], location: PieceLocation): RoamStep => ({
    state: next, effects, walkSpeed: 0, camera: { anvilFocus: location === 'anvil', watchHearth: false },
  });
  if (intents.inspect && facts.location === 'held') {
    return still({ ...state, pumping: false }, [{ type: 'remark', text: '' }, { type: 'enter', station: 'inspect' }], 'held');
  }

  const effects: StationEffect[] = [];
  let location = facts.location;
  if (intents.swapStock && canSwapStock(facts)) {
    const steel = OTHER_GRADE[facts.steel ?? 'mild'];
    // Fresh stock hands control back to roam, so this frame ends here.
    return still({ ...state, pumping: false }, [
      { type: 'freshStock', steel },
      { type: 'remark', text: `You take ${STEEL_NAMES[steel]} from the rack.` },
    ], 'rack');
  }
  if (intents.use) {
    const outcome = use({ location, lit: facts.lit }, facts.target);
    if (outcome.action?.type === 'ignite') {
      effects.push({ type: 'ignite' }, { type: 'remark', key: 'lit', text: 'The kindling catches.' });
    } else if (outcome.action?.type === 'magnet') {
      effects.push({ type: 'remark', text: magnetRemark(facts.magnetPull01 ?? 1, facts.magnetBodyPull01, facts.drawnBack) });
    } else if (outcome.action) {
      location = outcome.state.location;
      const flat = intents.lookCloser && outcome.action.type === 'place' && QUENCHES.includes(location);
      effects.push(flat ? { type: 'move', to: location, plunge: 'flat' } : { type: 'move', to: location });
    }
  }
  const plateWords = location === 'plate' && facts.temper ? plateRemark(facts.temper) : null;
  if (plateWords) effects.push({ type: 'remark', key: 'scaledPlate', everyS: SCALED_REMARK_EVERY_S, text: plateWords });
  // Q3: colours can show, but hardened metal hangs off the plate where they will not temper it.
  const hardOff = !plateWords && location === 'plate' && facts.temper ? hardOffRemark(facts.temper) : null;
  if (hardOff) effects.push({ type: 'remark', key: 'hardOffPlate', everyS: HARD_OFF_REMARK_EVERY_S, text: hardOff });
  // Laying the bar on the anvil (or in the vise, or at the grindstone) hands the smith to that station.
  const focus = FOCUS_STATION[location];
  if (focus) {
    effects.push({ type: 'enter', station: focus });
    return still({ ...state, pumping: false }, effects, location);
  }

  const moved = lookAndWalk(state.player, intents, facts.dtS, facts.walk ?? floorBoxes(facts.colliders, facts.walkBounds));
  const canPump = facts.target === 'bellows' || (facts.target === 'hearth' && location === 'hearth');
  const pumping = canPump && intents.pumpHeld && (state.pumping || intents.pumpPressed);
  return {
    state: { player: moved.player, pumping },
    effects,
    walkSpeed: moved.speed,
    camera: { anvilFocus: false, watchHearth: location === 'hearth' && facts.target === 'hearth' && intents.lookCloser },
  };
}
