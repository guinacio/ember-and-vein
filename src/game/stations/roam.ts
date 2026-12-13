/**
 * Roam: walking the smithy with the piece in the tongs or set down. E uses the rack, hearth, tub and anvil,
 * LMB works the bellows, and I turns a held piece over in the hand. Pure rule: no DOM, no three.js.
 */
import type { StationEffect } from '../../contracts/station';
import type { FloorBox, InteractableId } from '../../contracts/world';
import type { PieceLocation } from '../../contracts/workpiece';
import { stepPlayer } from '../movement';
import { FOCUS_STATION, use } from '../session';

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
  /** Shift: lean in to watch the coals. */
  lookCloser: boolean;
}

export interface RoamFacts {
  dtS: number;
  location: PieceLocation;
  lit: boolean;
  /** What the reticle rested on at the end of the previous frame. */
  target: InteractableId | null;
  colliders: readonly FloorBox[];
  walkBounds: FloorBox;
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
  if (intents.use) {
    const outcome = use({ location, lit: facts.lit }, facts.target);
    if (outcome.action?.type === 'ignite') {
      effects.push({ type: 'ignite' }, { type: 'remark', key: 'lit', text: 'The kindling catches.' });
    } else if (outcome.action) {
      location = outcome.state.location;
      effects.push({ type: 'move', to: location });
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
