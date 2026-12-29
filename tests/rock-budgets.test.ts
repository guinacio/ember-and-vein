/** What the rock costs (docs/07 §5): the core through its contract, and the work a player gives it. */
import { describe, expect, it } from 'vitest';
import type { RockCommand, RockCore } from '../src/contracts/rock';
import { THE_HILL } from '../src/rock/hill';
import { createMass } from '../src/rock/mass';
import { createRock } from '../src/rock/rockCore';
import { EDGES } from './helpers/rockBench';
import { dugHill } from './helpers/rockRooms';
import { AT_FACE, HILL, place, push, stand, swing, tick } from './helpers/rockWork';

const typical = (ms: readonly number[]) => [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)]!;
const time = (work: () => void) => {
  const from = performance.now();
  work();
  return performance.now() - from;
};

/** Sums and look-ups that have nothing to do with the rock. They take this long (ms) where nothing else runs. */
const YARDSTICK_MS = 4.5;
const yardstick = () => {
  const seen = new Map<number, number[]>();
  for (let i = 0; i < 24_000; i++) seen.set((i * 7919) % 32_768, [i, i * 0.5, Math.sqrt(i)]);
  let sum = 0;
  for (let i = 0; i < 32_768; i++) for (const v of seen.get(i) ?? []) sum += v * 1.0001;
  expect(sum).toBeGreaterThan(0);
};

/**
 * Times work that is done three times over: each step counts at its quickest, and of all steps of a kind the middle one.
 * The yardstick is timed among them, and by as much as it is late the machine is slow, and not the rock.
 */
function measure(work: (note: (kind: string, ms: number) => void) => void): { typical(kind: string): number; slowest(kind: string): number; count(kind: string): number } {
  const runs = [0, 1, 2].map(() => {
    const kinds = new Map<string, number[]>();
    const push = (kind: string, ms: number) => void kinds.set(kind, [...(kinds.get(kind) ?? []), ms]);
    let notes = 0;
    work((kind, ms) => {
      push(kind, ms);
      if (notes++ % 5 === 0) push('yardstick', time(yardstick));
    });
    return kinds;
  });
  const of = (kind: string) => runs[0]!.get(kind)!.map((ms, i) => Math.min(ms, ...runs.slice(1).map((run) => run.get(kind)![i]!)));
  const slow = Math.max(1, typical(of('yardstick')) / YARDSTICK_MS);
  return { typical: (kind) => typical(of(kind)) / slow, slowest: (kind) => Math.max(...of(kind)) / slow, count: (kind) => of(kind).length };
}
const report = (said: object) => console.info('rock budgets (ms):', JSON.stringify(said, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
/** Under the test runner the rock takes about half as long again as in the game's bundle. */
const RUNNER = 1.6;

describe('the budgets of docs/07 §5', () => {
  it('a blow, a tap and a push answer within 5 ms, a chunk is rebuilt within 4 ms, and the roof is looked at within 5 ms', () => {
    const took = measure((note) => {
      const core = createRock(HILL);
      stand(core, AT_FACE);
      core.snapshot();
      for (let i = 0; i < 120; i++) {
        // Harder than anybody strikes, so that the rock changes often: a change is what costs.
        const blow = { ...swing(place(i)), energyJ: 450 };
        note('blow', time(() => core.handle(blow)));
        note('tap', time(() => core.handle({ type: 'tap', at: place(i), dir: [1, 0, 0] })));
        note('push', time(() => core.handle(push(place(i)))));
        for (let p = 1; p < 10; p++) core.handle(push(place(i)));
        note('tick', time(() => core.step()));
        let count = 0;
        const ms = time(() => void (count = core.snapshot().chunks.length));
        if (count) note('chunk', ms / count);
        core.events();
      }
    });
    report({ ...Object.fromEntries(['blow', 'tap', 'push', 'tick', 'chunk'].map((kind) => [kind, took.typical(kind)])), slowestTick: took.slowest('tick'), chunksRebuilt: took.count('chunk') });
    for (const kind of ['blow', 'tap', 'push', 'tick']) expect(took.typical(kind), kind).toBeLessThan(5 * RUNNER);
    expect(took.typical('chunk')).toBeLessThan(4 * RUNNER);
    expect(took.count('chunk')).toBeGreaterThan(10);
  });

  /** What the ticks cost that carry the answer to a blow, where it changed the rock. */
  const answers = (open: () => RockCore, work: (i: number) => RockCommand[], count: number) => measure((note) => {
    const core = open();
    for (let i = 0; i < count; i++) {
      work(i).forEach((command) => core.handle(command));
      const changed = core.events().some((event) => (event.type === 'chipped' && Object.keys(event.kg).length > 0) || event.type === 'freed');
      const ms = time(() => core.step());
      if (changed) note('answer', ms);
      core.snapshot();
      tick(core, 2);
    }
  });
  const holds = (what: string, took: ReturnType<typeof measure>) => {
    report({ [what]: took.typical('answer'), slowest: took.slowest('answer'), changes: took.count('answer') });
    expect(took.count('answer')).toBeGreaterThan(10);
    expect(took.typical('answer')).toBeLessThan(5 * RUNNER);
  };
  it('nor does the answer take longer with the air shaft open and the draught going through the hill', () => {
    // Through to the old working and on into the hard ground, with the choke cleared: the draught goes through all of it.
    const through = dugHill([24, 0, 5.2], { min: [20.1, 0, 4.4], max: [31, 1.9, 6] }, { min: [25.5, 1.8, 4.8], max: [26.7, 3.8, 6] });
    const shaft = () => {
      const core = createRock(HILL, structuredClone(through));
      tick(core, 60);
      expect(Math.hypot(...core.snapshot().air.draught), 'it draws').toBeGreaterThan(0.05);
      stand(core, [5.5, 0, 10.4]);
      core.snapshot();
      return core;
    };
    holds('shaft', answers(shaft, (i) => [swing([4.8 + 1.4 * ((i * 0.37) % 1), 0, 11.1 + 1.4 * ((i * 0.61) % 1)], [0, -1, 0])], 25));
  });
  it('nor in a timbered room, where much roof hangs on much wood', () => {
    const dug = dugHill([22.5, 0, 5.2], { min: [20.1, 0, 3.5], max: [25.2, 1.95, 7] });
    const room = () => {
      const core = createRock(HILL, structuredClone(dug));
      let id = 0;
      for (let x = 20.6; x < 25; x += 0.8) for (const heightM of [1.9, 2.05, 2.2, 2.35, 1.75]) {
        core.handle({ type: 'setProp', prop: { id: ++id, at: [x, 0, 5.2], yaw: -Math.PI / 2, kind: 'set', heightM, widthM: 3.3, thicknessM: 0.18, wood: 'oak', moisture01: 0.2, tight01: 0.9 } });
        if (!core.events().some((event) => event.type === 'refused')) break;
      }
      tick(core, 60);
      expect(core.snapshot().props.length, 'it is timbered').toBeGreaterThan(5);
      return core;
    };
    // Blows up and down the walls, wherever they stand, and hard enough to change them often.
    const mass = createMass(THE_HILL, structuredClone(dug.data) as Parameters<typeof createMass>[1]);
    holds('room', answers(room, (i) => {
      const n = Math.floor(i / 3), side = n % 2 ? 1 : -1, x = 20.6 + 4 * ((n * 0.37) % 1), y = 0.3 + 1.3 * ((n * 0.61) % 1);
      let z = 5.25;
      while (mass.isOpen([x, y, z])) z += 0.02 * side;
      return [{ type: 'blow', at: [x, y, z - 0.02 * side], dir: [0, 0, side], energyJ: 1350, edge: EDGES.steelPick }];
    }, 60));
  });

  it('the mine as the player walks in stays within its triangles', () => {
    const core = createRock(HILL);
    stand(core, AT_FACE);
    const { chunks } = core.snapshot();
    expect(chunks.reduce((sum, chunk) => sum + chunk.planes.length, 0)).toBeLessThan(150_000);
  });
});
