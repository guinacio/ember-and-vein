/** The worker shell: runs the real module against a fake worker scope and clock. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STOCK } from '../src/contracts/constants';
import type { SimSnapshot, WorkerMessage } from '../src/contracts/sim';
import { forge } from '../src/forge';

describe('sim worker', () => {
  let nowMs = 0;
  let pump: () => void = () => {};
  const posted: SimSnapshot[] = [];
  let send: (message: WorkerMessage) => void;

  beforeEach(async () => {
    nowMs = 0;
    posted.length = 0;
    vi.resetModules();
    vi.stubGlobal('performance', { now: () => nowMs });
    vi.stubGlobal('postMessage', (snapshot: SimSnapshot) => posted.push(snapshot));
    vi.stubGlobal('setInterval', (handler: () => void) => {
      pump = handler;
      return 1;
    });
    vi.stubGlobal('onmessage', null);
    await import('../src/sim/sim.worker');
    const scope = globalThis as unknown as { onmessage: (event: { data: WorkerMessage }) => void };
    send = (data) => scope.onmessage({ data });
  });

  afterEach(() => vi.unstubAllGlobals());

  const advance = (ms: number) => {
    for (let t = 0; t < ms; t += 25) {
      nowMs += 25;
      pump();
    }
  };
  const tick = () => posted.at(-1)!.tick;

  it('ticks at the simulation rate', () => {
    advance(1000);
    expect(tick()).toBeGreaterThanOrEqual(19);
    expect(tick()).toBeLessThanOrEqual(20);
  });

  it('stops the clock while paused and does not catch up afterwards', () => {
    send({ type: 'ignite' });
    advance(500);
    const before = tick();
    send({ type: 'pause', paused: true });
    advance(5000);
    expect(tick()).toBe(before);
    send({ type: 'pause', paused: false });
    advance(100);
    expect(tick() - before).toBeLessThanOrEqual(3);
  });

  it('still publishes the effect of a command while paused', () => {
    send({ type: 'pause', paused: true });
    posted.length = 0;
    send({ type: 'ignite' });
    expect(posted).toHaveLength(1);
  });
});

describe('sim generations', () => {
  it('numbers snapshots by the resets applied before them', async () => {
    const { createSimCore } = await import('../src/sim/simCore');
    const core = createSimCore();
    expect(core.snapshot().generation).toBe(0);
    const geometry = forge.summarize(forge.createStock(STOCK));
    core.handle({ type: 'reset', geometry, carbonPct: STOCK.carbonPct });
    core.handle({ type: 'reset', geometry, carbonPct: STOCK.carbonPct });
    core.step();
    expect(core.snapshot().generation).toBe(2);
  });
});
