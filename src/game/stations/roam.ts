/**
 * Roam: walking the smithy with the piece in the tongs or set down. E uses the rack, hearth, tub, oil pot, temper
 * plate, magnet and anvil (Shift+E lays the piece into a quench flat), Q at the rack swaps unworked stock for the
 * other grade, LMB works the bellows, and I turns a held piece over in the hand. Pure rule: no DOM, no three.js.
 */
import type { StationEffect } from '../../contracts/station';
import type { FloorBox, InteractableId } from '../../contracts/world';
import type { Grip, PieceLocation, SteelGrade } from '../../contracts/workpiece';
import { stepPlayer } from '../movement';
import { freeSpan } from '../grip';
import { FOCUS_STATION, QUENCHES, use } from '../session';

export const LOOK_RAD_PER_PX = 0.0022;
export const MAX_PITCH = 1.45;

export interface PlayerPose {
  x: number;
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
  /** M5: the piece's grade (default mild) and whether it has been struck or cut (default false). */
  steel?: SteelGrade;
  worked?: boolean;
  /** M5: how hard the magnet pulls on the free end of the piece, 0..1 (default 1, a cold bar). */
  magnetPull01?: number;
}

export const STEEL_NAMES: Record<SteelGrade, string> = { mild: 'mild steel', highCarbon: 'high-carbon steel' };
const OTHER_GRADE: Record<SteelGrade, SteelGrade> = { mild: 'highCarbon', highCarbon: 'mild' };

/** The part of the bar the smith touches the magnet to: the free end, the outer 30 %. */
const MAGNET_SPAN01 = 0.3;

/** How hard the magnet pulls on the free end of the piece: the mean ferromagnetic fraction there, 0..1. */
export function freeEndPull(magnetic01: ArrayLike<number>, grip: Readonly<Grip>): number {
  const n = magnetic01.length;
  const { from01, to01 } = freeSpan(grip, 1 - MAGNET_SPAN01);
  const first = Math.min(n - 1, Math.floor(from01 * n));
  const last = Math.max(first, Math.ceil(to01 * n) - 1);
  let sum = 0;
  for (let i = first; i <= last; i++) sum += magnetic01[i]!;
  return sum / (last - first + 1);
}

/** What the smith learns from the magnet, in words (the hardening cue, docs/13 §4). */
export function magnetRemark(pull01: number): string {
  if (pull01 >= 0.6) return 'The magnet snaps to the steel.';
  if (pull01 >= 0.15) return 'A weak pull. Nearly there.';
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
      effects.push({ type: 'remark', text: magnetRemark(facts.magnetPull01 ?? 1) });
    } else if (outcome.action) {
      location = outcome.state.location;
      const flat = intents.lookCloser && outcome.action.type === 'place' && QUENCHES.includes(location);
      effects.push(flat ? { type: 'move', to: location, plunge: 'flat' } : { type: 'move', to: location });
    }
  }
  // Laying the bar on the anvil (or in the vise, or at the grindstone) hands the smith to that station.
  const focus = FOCUS_STATION[location];
  if (focus) {
    effects.push({ type: 'enter', station: focus });
    return still({ ...state, pumping: false }, effects, location);
  }

  const yaw = state.player.yaw - intents.lookDx * LOOK_RAD_PER_PX;
  const pitch = clamp(state.player.pitch - intents.lookDy * LOOK_RAD_PER_PX, -MAX_PITCH, MAX_PITCH);
  const moved = stepPlayer(
    state.player,
    yaw,
    { forward: intents.forward, strafe: intents.strafe },
    facts.dtS,
    facts.colliders,
    facts.walkBounds,
  );
  const canPump = facts.target === 'bellows' || (facts.target === 'hearth' && location === 'hearth');
  const pumping = canPump && intents.pumpHeld && (state.pumping || intents.pumpPressed);
  return {
    state: { player: { x: moved.x, z: moved.z, yaw, pitch }, pumping },
    effects,
    walkSpeed: moved.speed,
    camera: { anvilFocus: false, watchHearth: location === 'hearth' && facts.target === 'hearth' && intents.lookCloser },
  };
}
