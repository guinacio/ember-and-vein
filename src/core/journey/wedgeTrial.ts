/**
 * Alden's trial (docs/06 §3.1): the player's wedge in a limestone block, on a rock core of its own. The core decides what
 * the stone does and what the edge suffers in it, as in the mine. What the sledge does to the struck end is `strikeTool`.
 * The player may strike as lightly as they like. When the stone has parted, Alden strikes the wedge once himself.
 */
import type { CreateRockCore, RockEvent, Vec3 } from '../../contracts/rock';
import { NO_WEAR, passes, type Beat, type Outcome, type Trial } from '../../game/journey/trials';
import type { ToolEdge, ToolWear } from '../../contracts/tool';
import { strikeTool, type StruckBody } from '../../game/tools/struck';
import { addWear } from '../../game/tools/wear';

/** Alden's own drill made the holes. */
const DRILL: ToolEdge = { hardnessHV: 620, toughness01: 0.6, radiusM: 0.0004, angleRad: 1.2, widthM: 0.026, massKg: 1.3 };
const DRILL_J = 40;
const HOLE_M = 0.1;
/** The holes stand this far to each side of the middle (m). */
const APART_M = 0.1;
/** A quarryman's blows: his short ones are as heavy as a full one with the hand hammer. */
const SLEDGE_J = { least: 50, most: 90 } as const;
/**
 * Alden's own blow (J). Bog iron with 0.15 % of phosphorus, in the full body the anvil's guide draws, stands 135. Soft
 * clean iron stands 165 with 18 mm at the head.
 */
const PROOF_J = 150;
/** After this many blows without a split, the wedge is not going in. */
const MOST_BLOWS = 40;
/** A head spread by more than this gets a word (m). */
const SPREAD_M = 3e-4;
/** A wedge that leans by this much is bent (rad): one blow over its strength does it. */
const LEANS_RAD = 0.1;

type Failed = 'snapped' | 'headBroke' | 'bent';
const FAILED: Readonly<Record<Failed, string>> = {
  snapped: 'It snaps off level with the stone.', headBroke: 'A piece flies off the head.', bent: 'It leans over and stays there.',
};
const PROVED: Readonly<Record<Failed | 'held' | 'heldButSpread', string>> = {
  snapped: 'He strikes it once, and it snaps, flat across.', headBroke: 'He strikes it once, and a piece flies off the head.',
  bent: 'He strikes it once, and it leans over and stays there.', held: 'He strikes it once, as hard as he can. It rings, and it is as it was.',
  heldButSpread: 'He strikes it once, as hard as he can. The head spreads a little more.',
};

/** `edge`: the wedge as the rock meets it. `body`: as the sledge does. */
export function wedgeTrial(create: CreateRockCore, edge: ToolEdge, body: StruckBody): Trial {
  const core = create({ scene: 'block', drillGain: 8 });
  const run = (ticks = 1): RockEvent[] => {
    for (let i = 0; i < ticks; i++) core.step();
    return core.events();
  };
  core.handle({ type: 'player', at: [0, 0, 1], heightM: 1.75, lampLit: true });
  run();
  const block = core.snapshot().bodies[0];
  // The top of the stone, and the way it is longest.
  const at = block?.position ?? [0, 0, 0];
  let topY = 0, longX = 0, longZ = 0;
  const { positions } = block?.mesh ?? { positions: [] };
  for (let i = 0; i < positions.length; i += 3) {
    longX = Math.max(longX, Math.abs(positions[i]!));
    topY = Math.max(topY, positions[i + 1]!);
    longZ = Math.max(longZ, Math.abs(positions[i + 2]!));
  }
  const down: Vec3 = [0, -1, 0];
  const holes: number[] = [];
  for (const side of [-1, 1]) {
    // Across the shorter way, so that the longer one is halved.
    const [dx, dz] = longX >= longZ ? [0, side] : [side, 0];
    const mouth: Vec3 = [at[0] + dx * APART_M, at[1] + topY, at[2] + dz * APART_M];
    let hole: number | null = null, depthM = 0;
    for (let blow = 0; blow < 400 && depthM < HOLE_M; blow++) {
      core.handle({ type: 'drill', hole, at: mouth, dir: down, energyJ: DRILL_J, turnRad: 0.4, edge: DRILL, wet: true });
      for (const event of run()) if (event.type === 'drilled') [hole, depthM] = [event.hole, event.depthM];
      if (blow % 10 === 9 && hole !== null) core.handle({ type: 'clearHole', hole });
    }
    if (hole === null) continue;
    core.handle({ type: 'setWedge', hole, edge });
    holes.push(hole);
  }
  run();

  let blows = 0, deepest01 = 0, parted = false;
  /** What this blow did to the wedge, and all of them so far. */
  let blow: ToolWear = NO_WEAR, total: ToolWear = NO_WEAR;
  const suffer = (wear: ToolWear) => {
    blow = addWear(blow, wear);
    total = addWear(total, wear);
  };
  const failed = (): Failed | null =>
    total.broke === 'head' ? 'headBroke' : total.broke ? 'snapped' : Math.abs(total.bendRad) > LEANS_RAD ? 'bent' : null;
  const ends = (how: Outcome, text: string): Beat => ({ sound: how === 'bent' || how === 'blunt' ? 'thud' : 'crack', moved: deepest01, text, end: { how } });

  const strike = (energyJ: number): Beat => {
    blows++;
    suffer(strikeTool(body, energyJ));
    const atHead = failed();
    if (atHead) return ends(atHead, FAILED[atHead]);
    const hole = holes[blows % holes.length];
    if (hole !== undefined && body.drives01 > 0) {
      core.handle({ type: 'tapWedge', hole, energyJ: energyJ * body.drives01 });
      for (const event of run(4)) {
        if (event.type === 'wedged') {
          deepest01 = Math.max(deepest01, event.load01);
          suffer(event.wear);
        }
        parted ||= event.type === 'split';
      }
    }
    const inStone = failed();
    if (inStone) return ends(inStone, total.broke ? 'It breaks in the stone.' : FAILED[inStone]);
    if (parted) return { sound: 'crack', moved: 1, text: 'A crack runs from hole to hole, and the block falls in two. Alden reaches for his own sledge.', gaveWay: true };
    if (blows >= MOST_BLOWS) return ends('blunt', 'It jumps back out of the hole each time.');
    return { sound: body.drives01 > 0.2 ? 'strike' : 'thud', moved: deepest01, ...(body.drives01 <= 0.2 && blows === 3 ? { text: 'It bounces.' } : {}) };
  };
  /** Light strokes prove nothing, so the last one is his. */
  const prove = (): Beat => {
    suffer(strikeTool(body, PROOF_J));
    const how = failed() ?? (total.mushroomM > SPREAD_M ? 'heldButSpread' : 'held');
    return { sound: how === 'bent' ? 'thud' : passes(how) ? 'ring' : 'crack', moved: 1, text: PROVED[how], gaveWay: true, end: { how } };
  };
  return {
    prompt: () => (parted ? 'Click — let Alden strike it once' : 'Hold left mouse, then let go — strike the wedge'),
    act(power01) {
      blow = NO_WEAR;
      const beat = parted ? prove() : strike(SLEDGE_J.least + (SLEDGE_J.most - SLEDGE_J.least) * power01);
      return { ...beat, wear: blow };
    },
  };
}
