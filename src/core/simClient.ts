/** Main-thread handle on the simulation worker. */
import type { SimCommand, SimSnapshot, WorkerMessage } from '../contracts/sim';

export interface SimClient {
  send(command: SimCommand): void;
  /** Stops the simulation clock, e.g. while the player has stepped out. */
  setPaused(paused: boolean): void;
  /** Newest snapshot of the current bar, or null until the worker has one. */
  latest(): SimSnapshot | null;
  /**
   * The newest snapshot if the worker had handled every command sent so far, else null. Saves read this:
   * `latest()` can still show the bar from before a blow that has already changed the shape.
   */
  settled(): SimSnapshot | null;
}

export function createSimClient(): SimClient {
  const worker = new Worker(new URL('../sim/sim.worker.ts', import.meta.url), { type: 'module' });
  let snapshot: SimSnapshot | null = null;
  let generation = 0;
  let sent = 0;
  worker.onmessage = (event: MessageEvent<SimSnapshot>) => {
    if (event.data.generation === generation) snapshot = event.data;
  };
  worker.onerror = (event) => console.error('Simulation worker failed:', event.message);
  const post = (message: WorkerMessage) => worker.postMessage(message);
  return {
    send: (command) => {
      if (command.type === 'reset' || command.type === 'cut' || command.type === 'restore') {
        generation++;
        snapshot = null;
      }
      sent++;
      post(command);
    },
    setPaused: (paused) => post({ type: 'pause', paused }),
    latest: () => snapshot,
    settled: () => (snapshot && snapshot.handled >= sent ? snapshot : null),
  };
}
