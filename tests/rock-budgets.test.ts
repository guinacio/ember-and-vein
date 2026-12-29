/** What the rock costs (docs/07 §5): the core through its contract, and the work a player gives it. */
import { describe, expect, it } from 'vitest';
import type { RockCommand, RockCore } from '../src/contracts/rock';
import { THE_HILL } from '../src/rock/hill';
import { createMass } from '../src/rock/mass';
import { createRock } from '../src/rock/rockCore';
import { EDGES } from './helpers/rockBench';
import { dugHill } from './helpers/rockRooms';
import { AT_FACE, HILL, place, push, stand, swing, tick } from './helpers/rockWork';

describe('the budgets of docs/07 §5', () => {
  /** The middle of many, so that a busy machine does not decide it. */
  const typical = (ms: number[]) => [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)]!;
  const time = (work: () => void) => {
    const from = performance.now();
    work();
    return performance.now() - from;
  };
  it('a blow, a tap and a push answer within 5 ms, a chunk is rebuilt within 4 ms, and the roof is looked at within 5 ms', () => {
    const core = createRock(HILL);
    stand(core, AT_FACE);
    core.snapshot();
    const blows: number[] = [], taps: number[] = [], pushes: number[] = [], chunks: number[] = [], ticks: number[] = [];
    for (let i = 0; i < 240; i++) {
      // Harder than anybody strikes, so that the rock changes often: a change is what costs.
      const blow = { ...swing(place(i)), energyJ: 450 };
      blows.push(time(() => core.handle(blow)));
      taps.push(time(() => core.handle({ type: 'tap', at: place(i), dir: [1, 0, 0] })));
      for (let p = 0; p < 10; p++) pushes.push(time(() => core.handle(push(place(i)))));
      ticks.push(time(() => core.step()));
      let count = 0;
      const ms = time(() => void (count = core.snapshot().chunks.length));
      if (count) chunks.push(ms / count);
      core.events();
    }
    const said = { blow: typical(blows), tap: typical(taps), push: typical(pushes), chunk: typical(chunks), tick: typical(ticks), slowestTick: Math.max(...ticks), slowestBlow: Math.max(...blows), chunksRebuilt: chunks.length };
    console.info('rock budgets (ms):', JSON.stringify(said, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
    expect(said.blow).toBeLessThan(5);
    expect(said.tap).toBeLessThan(5);
    expect(said.push).toBeLessThan(5);
    expect(said.chunk).toBeLessThan(4);
    expect(said.tick).toBeLessThan(5);
    expect(chunks.length).toBeGreaterThan(10);
  });

  /**
   * What the ticks cost that carry the answer to a blow, where it changed the rock. The same work is done three times over
   * and each tick counted at its quickest: what a busy machine adds is not the rock's.
   */
  const answers = (open: () => RockCore, work: (i: number) => RockCommand[], count: number): number[] => {
    const runs = [0, 1, 2].map(() => {
      const core = open(), ticks: number[] = [];
      for (let i = 0; i < count; i++) {
        work(i).forEach((command) => core.handle(command));
        const changed = core.events().some((event) => (event.type === 'chipped' && Object.keys(event.kg).length > 0) || event.type === 'freed');
        const ms = time(() => core.step());
        if (changed) ticks.push(ms);
        core.snapshot();
        tick(core, 2);
      }
      return ticks;
    });
    return runs[0]!.map((ms, i) => Math.min(ms, runs[1]![i]!, runs[2]![i]!));
  };
  it('nor does the answer take longer with the air shaft open, or in a timbered room', () => {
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
    const inBog = answers(shaft, (i) => [swing([4.8 + 1.4 * ((i * 0.37) % 1), 0, 11.1 + 1.4 * ((i * 0.61) % 1)], [0, -1, 0])], 60);
    // Blows of the steel pick up and down the walls, wherever they stand.
    const mass = createMass(THE_HILL, structuredClone(dug.data) as Parameters<typeof createMass>[1]);
    const inRoom = answers(room, (i) => {
      const n = Math.floor(i / 6), side = n % 2 ? 1 : -1, x = 20.6 + 4 * ((n * 0.37) % 1), y = 0.3 + 1.3 * ((n * 0.61) % 1);
      let z = 5.25;
      while (mass.isOpen([x, y, z])) z += 0.02 * side;
      return [{ type: 'blow', at: [x, y, z - 0.02 * side], dir: [0, 0, side], energyJ: 450, edge: EDGES.steelPick }];
    }, 150);
    const said = { shaft: typical(inBog), room: typical(inRoom), slowest: Math.max(...inBog, ...inRoom), changes: [inBog.length, inRoom.length] };
    console.info('rock budgets (ms):', JSON.stringify(said, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
    expect(Math.min(...said.changes)).toBeGreaterThan(10);
    // Under the test runner the rock takes about half as long again as in the game's bundle: 5 ms there are 8 ms here.
    expect(said.shaft).toBeLessThan(8);
    expect(said.room).toBeLessThan(8);
  });

  it('the mine as the player walks in stays within its triangles', () => {
    const core = createRock(HILL);
    stand(core, AT_FACE);
    const { chunks } = core.snapshot();
    expect(chunks.reduce((sum, chunk) => sum + chunk.planes.length, 0)).toBeLessThan(150_000);
  });
});
