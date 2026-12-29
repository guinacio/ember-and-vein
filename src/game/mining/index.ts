/**
 * The digging rules: from the hands to commands for the rock (`contracts/mining.ts`).
 *
 * A stand-in that works every tool in the plainest way, so that M can build the hands that hold them. R replaces it.
 */
import type { MiningIntent, MiningRules, MiningStep, MiningTool, ToolPose } from '../../contracts/mining';
import type { RockCommand, RockEvent } from '../../contracts/rock';

/** Seconds of holding the button for a full swing. */
const WINDUP_S = 0.7;
/** Let go sooner than this and it was a tap, to listen. */
const TAP_S = 0.18;
const FULL_J: Readonly<Record<MiningTool, number>> = { pick: 90, sledge: 180, hammer: 45, drill: 45, wedge: 45, bar: 0 };
const PUSH_NM = 220;
const TURN_RAD = 0.35;

interface State {
  heldS: number;
  hole: number | null;
  turnRad: number;
}

const idle: State = { heldS: 0, hole: null, turnRad: 0 };

function step(state: State, intent: MiningIntent): MiningStep<State> {
  const { tool, hit } = intent;
  const out = (next: State, commands: RockCommand[], prompt: string | null, more: Partial<MiningStep<State>> = {}): MiningStep<State> =>
    ({ state: next, commands, prompt, charge01: null, pose: null, rooted: false, ...more });
  if (!tool) return out(idle, [], null);

  const turnRad = state.turnRad + intent.wheel * TURN_RAD;
  const heldS = intent.work || intent.workReleased ? state.heldS + intent.dtS : 0;
  const charge01 = Math.min(1, heldS / WINDUP_S);
  const pose: ToolPose = { tool: tool.is, windup01: intent.workReleased ? 0 : charge01, at: hit?.at ?? null, dir: hit?.dir ?? null, rollRad: turnRad };
  const words: Record<MiningTool, string> = {
    pick: 'Hold and let go — swing', sledge: 'Hold and let go — swing', hammer: 'Click — listen   ·   hold and let go — strike',
    drill: 'Click — strike   ·   wheel — turn it', wedge: 'Click — set it, then drive it', bar: 'Right button — push',
  };
  const prompt = hit ? words[tool.is] : null;

  if (tool.is === 'bar') {
    const commands: RockCommand[] = hit && intent.lean
      ? [{ type: 'pry', at: hit.at, dir: hit.dir, torqueNm: PUSH_NM, edge: tool.edge }] : [];
    return out({ ...idle, turnRad }, commands, prompt, { pose, rooted: commands.length > 0 });
  }
  if (!intent.workReleased || !hit) {
    return out({ ...state, heldS: intent.workReleased ? 0 : heldS, turnRad }, [], prompt, { pose, charge01: intent.work ? charge01 : null });
  }

  const { at, dir, on } = hit;
  const energyJ = FULL_J[tool.is] * Math.max(0.2, charge01);
  const commands: RockCommand[] = [];
  let { hole } = state;
  if (tool.is === 'drill') {
    hole = on.is === 'hole' ? on.hole : null;
    commands.push({ type: 'drill', hole, at, dir, energyJ, turnRad, edge: tool.edge, wet: intent.wet });
  } else if (tool.is === 'wedge') {
    if (on.is === 'hole') commands.push(on.wedged ? { type: 'tapWedge', hole: on.hole, energyJ } : { type: 'setWedge', hole: on.hole, edge: tool.edge });
  } else if (tool.is === 'hammer' && heldS < TAP_S) commands.push({ type: 'tap', at, dir });
  else commands.push({ type: 'blow', at, dir, energyJ, edge: tool.edge });
  return out({ heldS: 0, hole, turnRad: 0 }, commands, prompt, { pose });
}

const HEARD: Readonly<Record<Extract<RockEvent, { type: 'heard' }>['kind'], string>> = {
  ring: 'It rings clear', knock: 'A dull, heavy knock', drum: 'Hollow behind', rattle: 'It rattles: this piece is loose',
};

const rules: MiningRules<State> = {
  start: () => idle,
  step,
  heard: (state) => state,
  release: (state) => ({ ...state, heldS: 0 }),
  caption(event) {
    if (event.type === 'heard') return HEARD[event.kind];
    if (event.type === 'roof') return ['Grit trickles from the roof', 'The roof is cracking', 'A sharp crack overhead'][event.level - 1]!;
    return event.type === 'propCreaks' ? 'The prop creaks' : null;
  },
};

export const mining: MiningRules = rules as MiningRules;
