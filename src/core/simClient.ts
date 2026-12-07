/** Main-thread handle on the simulation worker. */
import type { SimCommand, SimSnapshot, WorkerMessage } from '../contracts/sim';

export interface SimClient {
  send(command: SimCommand): void;
  /** Stops the simulation clock, e.g. while the player has stepped out. */
  setPaused(paused: boolean): void;
  /** Newest snapshot of the current bar, or null until the worker has one. */
  latest(): SimSnapshot | null;
}

export function createSimClient(): SimClient {
  const worker = new Worker(new URL('../sim/sim.worker.ts', import.meta.url), { type: 'module' });
  let snapshot: SimSnapshot | null = null;
  let resets = 0;
  worker.onmessage = (event: MessageEvent<SimSnapshot>) => {
    // A snapshot posted before the last reset describes a bar that is gone.
    if (event.data.generation === resets) snapshot = event.data;
  };
  worker.onerror = (event) => console.error('Simulation worker failed:', event.message);
  const post = (message: WorkerMessage) => worker.postMessage(message);
  return {
    send: (command) => {
      if (command.type === 'reset') {
        resets++;
        snapshot = null;
      }
      post(command);
    },
    setPaused: (paused) => post({ type: 'pause', paused }),
    latest: () => snapshot,
  };
}
