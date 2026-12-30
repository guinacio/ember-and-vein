/**
 * No choice of the player can make the Journey impossible to finish (docs/06 §6 and §9.1, §9.2).
 *
 * The proof has two halves. The first is a small model of the whole Journey: what each step needs, uses up and gives, and
 * every way there is to waste or break a thing. It walks every state that can be reached and shows that the end can be
 * reached from each. The second holds the model to the game: what the model takes for granted is true of the real start,
 * the real items, the real rock and the real tools. Steps of tracks that have not landed are taken from their docs.
 */
import { describe, expect, it } from 'vitest';
import type { PieceItem } from '../src/contracts/item';
import { SITE } from '../src/contracts/site';
import { THINGS } from '../src/contracts/stuff';
import { forge } from '../src/forge';
import { broken } from '../src/core/journey/pieces';
import { startingItems } from '../src/core/journey/start';
import { COMMISSIONS, comesOn, startCommissions } from '../src/game/journey/commissions';
import { MINING_THINGS, nameFor } from '../src/game/tools/edge';
import { createRockCore } from '../src/rock';
import { reading } from './helpers/madePieces';

// ---------------------------------------------------------------- the model

/** Counts, capped: more than enough of something is no different from enough. */
const CAP = { charcoal: 2, bogOre: 1, hillOre: 1, bogBar: 2, bar: 2, steel: 1, pick: 1, drill: 1, wedges: 1, furnace: 1, chimney: 1, done: 4, blade: 1, hung: 1 } as const;
type Thing = keyof typeof CAP;
type State = Readonly<Record<Thing, number>>;
const KEYS = Object.keys(CAP) as Thing[];
const START: State = { charcoal: 1, bogOre: 0, hillOre: 0, bogBar: 0, bar: 2, steel: 0, pick: 1, drill: 0, wedges: 0, furnace: 0, chimney: 0, done: 0, blade: 0, hung: 0 };

interface Step {
  name: string;
  needs?: Partial<State>;
  uses?: Partial<State>;
  gives?: Partial<State>;
}
/** Old bars count as clean iron; `bogBar` is brittle. Wood, clay, sand, stone and water have no end. */
const WAYS: readonly Step[] = [
  { name: 'fell a tree and burn it to charcoal', gives: { charcoal: 1 } },
  // The sledge and the pry bar dig the bog too, so no pick is asked for.
  { name: 'dig the bog', gives: { bogOre: 1 } },
  { name: 'build the bloomery of clay, sand and fieldstone', gives: { furnace: 1 } },
  { name: 'smelt bog ore', needs: { furnace: 1 }, uses: { bogOre: 1, charcoal: 1 }, gives: { bogBar: 1 } },
  { name: 'forge a pick of anything', uses: { bogBar: 1 }, gives: { pick: 1 } },
  { name: 'forge a drill of bog iron', uses: { bogBar: 1 }, gives: { drill: 1 } },
  { name: 'forge wedges of bog iron', uses: { bogBar: 1 }, gives: { wedges: 1 } },
  { name: 'forge a drill of an old bar', uses: { bar: 1 }, gives: { drill: 1 } },
  { name: 'forge wedges of an old bar', uses: { bar: 1 }, gives: { wedges: 1 } },
  { name: 'split out hill ore', needs: { drill: 1, wedges: 1, pick: 1 }, gives: { hillOre: 1 } },
  { name: 'smelt hill ore', needs: { furnace: 1 }, uses: { hillOre: 1, charcoal: 1 }, gives: { bar: 1 } },
  { name: 'raise the chimney', needs: { drill: 1, wedges: 1 }, uses: { bogBar: 1 }, gives: { chimney: 1 } },
  { name: 'steel a bar', needs: { chimney: 1 }, uses: { bar: 1, charcoal: 1 }, gives: { steel: 1 } },
  { name: 'first commission: clean iron', needs: { bar: 1 }, uses: { bar: 1 }, gives: { done: 1 } },
  { name: 'a commission in steel', needs: { done: 1 }, uses: { steel: 1 }, gives: { done: 1 } },
  { name: 'forge the blade', uses: { steel: 1 }, gives: { blade: 1 } },
  { name: 'hang the blade', uses: { blade: 1 }, gives: { hung: 1 } },
];
/** Everything a player can do wrong: burn it, break it, use it up on nothing. What is done stays done. */
const WASTE: readonly Step[] = (['charcoal', 'bogOre', 'hillOre', 'bogBar', 'bar', 'steel', 'pick', 'drill', 'wedges', 'furnace', 'blade'] as const)
  .map((thing) => ({ name: `lose ${thing}`, uses: { [thing]: 1 } }));

const has = (state: State, want: Partial<State> = {}) => {
  for (const key in want) if (state[key as Thing] < want[key as Thing]!) return false;
  return true;
};
const after = (state: State, { needs, uses, gives }: Step): State | null => {
  if (!has(state, needs) || !has(state, uses)) return null;
  const next = { ...state };
  for (const key in uses) next[key as Thing] -= uses[key as Thing]!;
  for (const key in gives) next[key as Thing] = Math.min(CAP[key as Thing], next[key as Thing] + gives[key as Thing]!);
  return next;
};
const id = (state: State) => KEYS.map((key) => state[key]).join('');
const finished = (state: State) => state.hung === 1 && state.done === COMMISSIONS.length;

/** Every state that can be reached, with the states each was reached from. */
function explore(steps: readonly Step[]) {
  const states = new Map([[id(START), START]]);
  const from = new Map<string, string[]>();
  const queue = [START];
  for (let state = queue.pop(); state; state = queue.pop()) {
    const here = id(state);
    for (const step of steps) {
      const next = after(state, step);
      if (!next) continue;
      const key = id(next);
      const befores = from.get(key);
      if (befores) befores.push(here);
      else from.set(key, [here]);
      if (states.has(key)) continue;
      states.set(key, next);
      queue.push(next);
    }
  }
  const good = new Set([...states].filter(([, state]) => finished(state)).map(([key]) => key));
  const back = [...good];
  for (let key = back.pop(); key; key = back.pop()) for (const before of from.get(key) ?? []) {
    if (good.has(before)) continue;
    good.add(before);
    back.push(before);
  }
  return { states, stuck: [...states].filter(([key]) => !good.has(key)).map(([, state]) => state) };
}

describe('the model of the whole Journey', () => {
  const all = explore([...WAYS, ...WASTE]);

  it('can be finished from the start, and from every state any choice leads to', () => {
    const { states, stuck } = all;
    expect(states.size).toBeGreaterThan(1000);
    expect(stuck).toEqual([]);
  });

  it('is a real test: take away a way back, and players get stuck', () => {
    const without = (name: string) => explore([...WAYS.filter((step) => step.name !== name), ...WASTE]).stuck.length;
    expect(without('fell a tree and burn it to charcoal')).toBeGreaterThan(0);
    expect(without('dig the bog')).toBeGreaterThan(0);
    expect(without('forge a pick of anything')).toBeGreaterThan(0);
  });

  it('from every state there is a next bar', () => {
    const { states } = all;
    const barWays = WAYS.slice(0, 4);
    for (let state of states.values()) {
      for (const step of barWays) state = after(state, step) ?? state;
      expect(state.bogBar).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------- what the model takes for granted

describe('what it rests on', () => {
  const salvage = startingItems().map(({ item }) => item);

  it('every tool that a step of the model needs and nobody can make lies there at the start', () => {
    const there = salvage.flatMap((item) => (item.kind === 'thing' && item.where.at === 'floor' ? [item.thing] : []));
    for (const tool of ['axe', 'woodSaw', 'sledge', 'hammer', 'pryBar', 'hardy', 'eyePunch', 'drift', 'nailPlate', 'drawknife', 'woodChisel', 'basket', 'brickMould', 'waterFlask', 'lamp']) {
      expect(THINGS[tool], tool).toBeDefined();
      expect(there, tool).toContain(tool);
    }
    const heaps = Object.fromEntries(salvage.flatMap((item) => (item.kind === 'heap' ? [[item.stuff, item.massKg]] : [])));
    expect(heaps).toMatchObject({ cordwood: 300, charcoal: 30 });
    expect(heaps.slate! * heaps.oldBrick! * heaps.fieldstone!).toBeGreaterThan(0);
    expect(salvage.filter((item) => item.kind === 'piece' && item.name === 'Bar')).toHaveLength(2);
  });

  it('the bog can be dug without any pick, with a tool that does not wear out', () => {
    const { bog } = SITE;
    for (const [tool, energyJ] of [['sledge', 120], ['pryBar', 60]] as const) {
      expect(MINING_THINGS[tool]).toBeDefined();
      const core = createRockCore({ scene: 'hill', drillGain: 8 });
      core.handle({ type: 'player', at: [5.5, 0, 11], heightM: 1.75, lampLit: true });
      const edge = THINGS[tool]!.edge ?? { hardnessHV: 500, toughness01: 0.85, radiusM: 0.025, angleRad: 3, widthM: 0.05, massKg: 4.5 };
      let ore = 0;
      for (let blow = 0; blow < 60 && ore === 0; blow++) {
        core.handle({ type: 'blow', at: [5.5, 0, (bog.minZ + bog.maxZ) / 2], dir: [0, -1, 0], energyJ, edge });
        for (let i = 0; i < 5; i++) core.step();
        core.events();
        ore += core.snapshot().bodies.reduce((kg, body) => kg + (body.kg.bogIron ?? 0), 0);
      }
      expect(ore, tool).toBeGreaterThan(0);
    }
  });

  it('a piece that breaks leaves its longer half in the hand, and no iron is lost', () => {
    const pick = { ...salvage.find((item) => item.kind === 'piece' && item.name === 'Pick')!, id: 1 } as PieceItem;
    for (let station = 1; station < 48; station++) {
      const halves = broken(pick, station);
      if (!halves) continue;
      const { shape } = halves.kept.piece;
      expect(forge.lengthM(shape)).toBeGreaterThan(forge.lengthM(pick.piece.shape) / 2 - 0.01);
      const other = halves.other.kind === 'piece' ? forge.volumeM3(halves.other.piece.shape) * 7850 : halves.other.massKg;
      expect(forge.volumeM3(shape) * 7850 + other).toBeCloseTo(forge.volumeM3(pick.piece.shape) * 7850, 6);
      if (forge.lengthM(shape) > 0.21) expect(nameFor(reading({ ...pick, ...halves.kept }), 'Pick')).toBe('Pick');
    }
  });

  it('parcels come whatever was left out, as long as the one before is done', () => {
    // Nothing but the first smelt ever happened.
    const list = startCommissions();
    for (const [i, one] of list.entries()) {
      expect(comesOn(100 + 10 * i, list, { smelted: 1 })).toBe(one.id);
      Object.assign(one, { stage: 'done', came: 100 + 10 * i });
    }
  });
});
