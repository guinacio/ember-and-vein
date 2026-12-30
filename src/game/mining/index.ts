/**
 * The digging rules: from the hands to commands for the rock (`contracts/mining.ts`, docs/03 §4 and §10). A quick tap
 * sounds the rock, a held and released button swings. What the rock answers shapes the next prompt.
 */
import type { MiningIntent, MiningRules, MiningStep, MiningTool, RockHit, ToolPose } from '../../contracts/mining';
import type { Prompt } from '../../contracts/presentation';
import { ROCK, type RockCommand, type RockEvent, type Vec3 } from '../../contracts/rock';
import { teach } from '../lessons';

/** Seconds of holding the button for a full swing, by tool: weight takes time. */
const WINDUP_S: Readonly<Record<MiningTool, number>> = { pick: 0.7, sledge: 0.95, hammer: 0.5, drill: 0.5, wedge: 0.5, bar: 1 };
/** Let go sooner than this and it was a tap, to listen. */
const TAP_S = 0.18;
/** Energy of a full swing (J). A hammer strikes the drill and the wedges too. */
const FULL_J: Readonly<Record<MiningTool, number>> = { pick: 90, sledge: 180, hammer: 45, drill: 45, wedge: 60, bar: 0 };
/** A sledge on a wedge is held short. */
const SLEDGE_ON_WEDGE_J = 110;
const LEAST_01 = 0.2;
/** Shift: the swing goes no further back than this. */
const FINE_01 = 0.45;
/** A person's weight on a bar (N m). */
const PUSH_NM = 260, PUSH_FINE_NM = 130;
/** One notch of the wheel: two make an eighth of a turn. */
const NOTCH_RAD = Math.PI / 8;
/** The drill stays in its hole while the eye wanders this far from it (m). */
const SAME_HOLE_M = 0.05;
const DUSTY = 0.6;
/** Rounder than this (m), a point presses more than it tears: about one blow in three brings nothing out of the bog. */
const ROUND_M = 0.0045;
/** Thicker than this (m), a point starts no crack between beds of limestone, however often it strikes. The anvil alone leaves it so. */
const OPENS_M = 0.0016;
/** The end of a drill rounder than this (m) crushes the rock and hardly cuts it: twice the blows, and more. */
const THICK_M = 0.002;

interface Drilling { hole: number; at: Vec3; depthM: number; dust01: number; jammed: boolean }
interface State {
  tool: MiningTool | null;
  heldS: number;
  /** The hole the drill stands in. */
  drilling: Drilling | null;
  /** Turned since the last blow, and in all, for the eye. */
  turnRad: number;
  rollRad: number;
  leaned: boolean;
  /** Time pushed that no command has gone out for yet, and whether the rock said no to this push. */
  pushedS: number;
  balked: boolean;
  /** What was wrong with the edge at the last blow: a pick at standing rock that has lost its point, or a point or an edge that the wheel would thin. */
  dull: 'round' | 'thick' | null;
  /** Said by the next step. */
  remark: { text: string; key: string } | null;
}

const idle: State = { tool: null, heldS: 0, drilling: null, turnRad: 0, rollRad: 0, leaned: false, pushedS: 0, balked: false, dull: null, remark: null };
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const into = ({ normal }: RockHit): Vec3 => [-normal[0], -normal[1], -normal[2]];

/** What a hole here would run along, in a miner's words. */
function lies({ plane, normal, on }: RockHit): string {
  if (on.is === 'crack') return 'along the crack';
  // Beds lie nearly flat, so a hole into a wall runs along them and one into a bed's own face goes through them.
  return plane === 'bed' || Math.abs(normal[1]) > 0.7 ? 'across the grain' : 'along the bed';
}

/** Over a prop only a hammer or a sledge does anything. */
const AT_PROP: Readonly<Record<MiningTool, string>> = {
  hammer: 'Hold left mouse, then let go — knock the prop out', sledge: 'Hold left mouse, then let go — knock the prop out',
  pick: 'A prop   ·   a hammer or a sledge knocks it out', bar: 'A prop   ·   the pry bar slips on it, a hammer knocks it out',
  drill: 'A prop   ·   the drill is for rock', wedge: 'A prop   ·   a wedge needs a hole in rock',
};
const knocksProps = (tool: MiningTool) => tool === 'hammer' || tool === 'sledge';

/** The two things a tool does to standing rock. Every press of the button counts for both, so listening has its turn after swinging. */
const swings = (does: string): Prompt => [teach('swing', ['left'], `Hold left mouse, then let go — ${does}`, 4), teach('listen', ['left'], 'Quick tap — listen to the rock', 10)];

function promptFor(state: State, tool: MiningTool, hit: RockHit): Prompt {
  const { on } = hit;
  if (on.is === 'prop') return AT_PROP[tool];
  switch (tool) {
    case 'pick': case 'sledge': case 'hammer':
      if (on.is === 'hole' && on.wedged && tool !== 'pick') return 'Hold left mouse, then let go — drive the wedge';
      if (on.is === 'body') return tool === 'hammer' ? 'Quick tap — listen' : 'Hold left mouse, then let go — break it';
      return swings(tool === 'hammer' ? 'strike' : 'swing');
    case 'drill': {
      if (on.is === 'hole' && on.wedged) return 'There is a wedge in this hole';
      const hole = holeAt(state, hit), known = state.drilling?.hole === hole ? state.drilling : null;
      if (hole === null) return `Hold left mouse, then let go — start a hole, ${lies(hit)}`;
      if (known?.jammed) return 'It sticks   ·   wheel — turn it';
      if (known && known.dust01 > DUSTY) return 'Dust packs the hole   ·   right mouse — draw the drill out';
      return 'Hold left mouse, then let go — strike   ·   wheel — turn it a little';
    }
    case 'wedge':
      if (on.is !== 'hole') return 'A wedge needs a hole';
      return on.wedged ? 'Hold left mouse, then let go — drive it   ·   each in turn' : 'Click — set feathers and a wedge';
    case 'bar':
      if (on.is === 'hole' && on.wedged) return 'Click — draw the wedge';
      return on.is === 'body' ? 'Hold right mouse — lever it over' : 'Hold right mouse at a crack — push   ·   quick tap — listen';
  }
}

/** The hole the drill goes on with: the one under the reticle, or the one it stands in while the eye wanders a little. */
const holeAt = ({ drilling }: State, { on, at }: RockHit): number | null =>
  on.is === 'hole' ? on.hole : drilling && apart(at, drilling.at) < SAME_HOLE_M ? drilling.hole : null;

/** What keeps this edge from doing its work in this blow. */
function dullness(command: RockCommand, { is, edge }: NonNullable<MiningIntent['tool']>, { on }: RockHit): State['dull'] {
  if (command.type === 'drill') return edge.radiusM > THICK_M ? 'thick' : null;
  if (command.type !== 'blow' || is !== 'pick' || on.is === 'body') return null;
  return edge.radiusM > ROUND_M ? 'round' : edge.radiusM > OPENS_M ? 'thick' : null;
}

/** What letting go of the button does. */
function strike(state: State, intent: MiningIntent, hit: RockHit, tool: MiningTool, charge01: number, tapped: boolean): RockCommand | null {
  const { at, dir, on } = hit, { edge } = intent.tool!;
  const share = Math.max(LEAST_01, charge01), energyJ = FULL_J[tool] * share;
  // Nobody brings a roof down by sounding it.
  if (on.is === 'prop') return knocksProps(tool) && !tapped ? { type: 'knockProp', id: on.prop } : null;
  switch (tool) {
    case 'drill':
      return { type: 'drill', hole: holeAt(state, hit), at, dir: into(hit), energyJ, turnRad: state.turnRad, edge, wet: intent.wet };
    case 'wedge':
      if (on.is !== 'hole') return null;
      return on.wedged ? { type: 'tapWedge', hole: on.hole, energyJ } : { type: 'setWedge', hole: on.hole, edge };
    case 'hammer': case 'sledge':
      if (on.is === 'hole' && on.wedged) return { type: 'tapWedge', hole: on.hole, energyJ: tool === 'sledge' ? SLEDGE_ON_WEDGE_J * share : energyJ };
      break;
    case 'bar':
      if (on.is === 'hole' && on.wedged) return { type: 'pullWedge', hole: on.hole };
      return tapped ? { type: 'tap', at, dir } : null;
  }
  return tapped ? { type: 'tap', at, dir } : { type: 'blow', at, dir, energyJ, edge };
}

function step(was: State, intent: MiningIntent): MiningStep<State> {
  const { tool, hit } = intent;
  if (!tool) return { state: idle, commands: [], prompt: null, charge01: null, pose: null, rooted: false };
  // A swing begun with one tool does not land with another.
  let state: State = was.tool === tool.is ? was : { ...idle, tool: tool.is, remark: was.remark };
  const commands: RockCommand[] = [];
  const { remark } = state;
  const turn = tool.is === 'drill' ? intent.wheel * NOTCH_RAD : 0;
  const heldS = intent.work || intent.workReleased ? state.heldS + intent.dtS : 0;
  const reach01 = Math.min(intent.fine ? FINE_01 : 1, heldS / WINDUP_S[tool.is]);
  state = { ...state, heldS, turnRad: state.turnRad + turn, rollRad: state.rollRad + turn, remark: null };

  if (intent.workReleased) {
    const command = hit && was.tool === tool.is && was.heldS > 0 ? strike(state, intent, hit, tool.is, reach01, heldS < TAP_S) : null;
    if (command) commands.push(command);
    state = { ...state, heldS: 0, dull: command ? dullness(command, tool, hit!) : null, ...(command?.type === 'drill' ? { turnRad: 0 } : {}) };
  }

  // Leaning in draws the drill out of its hole, and the dust with it.
  const hole = tool.is === 'drill' && hit && !(hit.on.is === 'hole' && hit.on.wedged) ? holeAt(state, hit) : null;
  if (hole !== null && intent.lean && !was.leaned) {
    commands.push({ type: 'clearHole', hole });
    if (state.drilling?.hole === hole) state = { ...state, drilling: { ...state.drilling, dust01: 0, jammed: false } };
  }
  const atProp = hit?.on.is === 'prop';
  const pushing = tool.is === 'bar' && intent.lean && hit !== null && !atProp && !state.balked;
  if (pushing) {
    // The rock counts pushes by its own ticks, whatever the frame rate is.
    let pushedS = state.pushedS + intent.dtS;
    for (; pushedS >= ROCK.dt - 1e-9; pushedS -= ROCK.dt) {
      commands.push({ type: 'pry', at: hit.at, dir: hit.dir, torqueNm: intent.fine ? PUSH_FINE_NM : PUSH_NM, edge: tool.edge });
    }
    state = { ...state, pushedS };
  } else state = { ...state, pushedS: 0, balked: state.balked && intent.lean };
  state = { ...state, leaned: intent.lean };

  const { drilling } = state;
  const stands = hole !== null && drilling?.hole === hole;
  const pose: ToolPose = {
    tool: tool.is, windup01: intent.workReleased ? 0 : Math.min(1, reach01),
    at: stands ? drilling.at : hit?.at ?? null, dir: hit ? (tool.is === 'drill' ? into(hit) : hit.dir) : null, rollRad: state.rollRad,
  };
  return {
    state, commands, prompt: hit ? promptFor(state, tool.is, hit) : null, pose, rooted: pushing,
    charge01: intent.work && tool.is !== 'bar' && !(atProp && !knocksProps(tool.is)) && !(tool.is === 'wedge' && hit?.on.is === 'hole' && !hit.on.wedged) ? reach01 : null,
    ...(remark ? { remark } : {}),
  };
}

const HEARD: Readonly<Record<Extract<RockEvent, { type: 'heard' }>['kind'], string>> = {
  ring: 'It rings clear: sound rock', knock: 'A dull, heavy knock: ore, or something as heavy', drum: 'Hollow behind', rattle: 'It rattles: this piece is loose',
};
const ROOF = ['Grit trickles from the roof', 'The roof is cracking', 'A sharp crack overhead'] as const;

function heard(state: State, event: RockEvent): State {
  switch (event.type) {
    case 'drilled': {
      const { hole, at, depthM, dust01, jammed } = event;
      const first = event.jammed && !state.drilling?.jammed ? { text: 'The bit has fallen back into its own slot. Turn it a little after each blow.', key: 'mining:jam' } : null;
      const thick = state.dull && !jammed ? { text: 'It goes in by a hair at each blow: the edge of the drill is too thick. The wheel would thin it.', key: 'mining:thick' } : null;
      return { ...state, drilling: { hole, at, depthM, dust01, jammed }, remark: first ?? thick ?? state.remark };
    }
    case 'chipped':
      if (event.bounced && event.sparks01 > 0.3) return { ...state, remark: { text: 'It sparks and bounces. This rock is too hard for the pick as it is.', key: 'mining:bounce' } };
      if (state.dull === 'round' && !Object.keys(event.kg).length) return { ...state, remark: { text: 'The point is too round to bite. It wants the fire and the anvil.', key: 'mining:blunt' } };
      return state.dull === 'thick' && event.bounced
        ? { ...state, remark: { text: 'It bounces off: the point is still too thick for rock like this. The wheel would thin it.', key: 'mining:unground' } } : state;
    case 'wedged':
      return event.stuck ? { ...state, remark: { text: 'It binds: this wedge is far ahead of the others. Bring them up level.', key: 'mining:stuck' } } : state;
    case 'split': case 'holesLost':
      return state.drilling && event.holes.includes(state.drilling.hole) ? { ...state, drilling: null } : state;
    case 'refused':
      return state.tool === 'bar' ? { ...state, balked: true } : state.tool === 'drill' ? { ...state, drilling: null } : state;
    default:
      return state;
  }
}

const rules: MiningRules<State> = {
  start: () => idle,
  step,
  heard,
  release: (state) => ({ ...state, heldS: 0, pushedS: 0, leaned: false, balked: false }),
  caption(event) {
    switch (event.type) {
      case 'heard': return HEARD[event.kind];
      case 'roof': return ROOF[event.level - 1]!;
      case 'propCreaks': return event.load01 >= 1 ? 'A prop groans under the roof' : 'The prop creaks';
      case 'propBroke': return 'A prop breaks';
      case 'fell': return 'The roof comes down';
      case 'split': return event.clean ? 'The rock parts with a dull crack' : 'The rock breaks raggedly';
      default: return null;
    }
  },
};

export const mining: MiningRules = rules as MiningRules;
