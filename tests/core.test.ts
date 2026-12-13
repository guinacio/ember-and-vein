/** The DOM-free pieces of the wiring layer. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SimSnapshot } from '../src/contracts/sim';
import { createPresence } from '../src/core/presence';
import { createSimClient } from '../src/core/simClient';
import { createWheelGesture, WHEEL_QUIET_MS } from '../src/core/wheel';

describe('presence', () => {
  // Regression: a hidden tab gets no frames, so the simulation kept heating the bar.
  it('counts hiding the tab as stepping out, without waiting for a frame', () => {
    let listener = () => {};
    const page = { hidden: false, addEventListener: (_: string, next: () => void) => void (listener = next) };
    const changes: boolean[] = [];
    const presence = createPresence(page, (active) => changes.push(active));
    presence.set(true);
    presence.set(true);
    page.hidden = true;
    listener();
    expect(changes).toEqual([true, false]);
    page.hidden = false;
    listener(); // coming back needs a click, which the frame loop reports
    expect(changes).toEqual([true, false]);
  });
});

describe('wheel gesture', () => {
  // Regression: one touchpad swipe turned the bar several quarter turns.
  it('gives one step for a whole stream of events', () => {
    const gesture = createWheelGesture();
    const steps = Array.from({ length: 20 }, (_, i) => gesture(8, i * 16));
    expect(steps.filter((s) => s !== 0)).toEqual([1]);
  });

  it('gives another step after a pause, in the direction scrolled', () => {
    const gesture = createWheelGesture();
    expect(gesture(100, 0)).toBe(1);
    expect(gesture(-100, WHEEL_QUIET_MS + 50)).toBe(-1);
    expect(gesture(0, 5000)).toBe(0);
  });
});

describe('sim client', () => {
  afterEach(() => vi.unstubAllGlobals());

  // Regression: a fresh bar glowed with the old bar's heat until the worker caught up.
  it('drops the old bar snapshot on reset, including one still in flight', () => {
    let worker: { onmessage: (event: { data: SimSnapshot }) => void };
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = () => {};
        onerror = null;
        constructor() {
          worker = this as unknown as typeof worker;
        }
        postMessage() {}
      },
    );
    const sim = createSimClient();
    const reset = () => sim.send({ type: 'reset', geometry: {} as never, carbonPct: 0.2 });
    const arrive = (generation: number, tick: number) => worker.onmessage({ data: { generation, tick } as SimSnapshot });

    reset();
    arrive(1, 10);
    expect(sim.latest()?.tick).toBe(10);
    reset();
    expect(sim.latest()).toBeNull();
    arrive(1, 11);
    expect(sim.latest()).toBeNull();
    arrive(2, 12);
    expect(sim.latest()?.tick).toBe(12);
  });

  // Regression (M0 review): a save taken right after a blow paired the struck shape with a snapshot the worker
  // posted before it had seen that blow.
  it('settles only once the worker has handled every command sent', () => {
    let worker: { onmessage: (event: { data: SimSnapshot }) => void };
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = () => {};
        onerror = null;
        constructor() {
          worker = this as unknown as typeof worker;
        }
        postMessage() {}
      },
    );
    const sim = createSimClient();
    const arrive = (tick: number, handled: number) => worker.onmessage({ data: { generation: 1, tick, handled } as SimSnapshot });
    sim.send({ type: 'reset', geometry: {} as never, carbonPct: 0.2 });
    arrive(1, 1);
    expect(sim.settled()?.tick).toBe(1);

    sim.send({ type: 'strike', strain: new Float32Array(), energyJ: 60, geometry: {} as never });
    expect(sim.latest()?.tick).toBe(1);
    expect(sim.settled()).toBeNull();
    arrive(2, 1); // posted before the worker read the blow
    expect(sim.latest()?.tick).toBe(2);
    expect(sim.settled()).toBeNull();
    arrive(3, 2);
    expect(sim.settled()?.tick).toBe(3);

    sim.setPaused(true); // clock controls are not commands
    expect(sim.settled()?.tick).toBe(3);
  });
});
