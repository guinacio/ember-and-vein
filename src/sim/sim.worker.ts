/**
 * Simulation worker: a thin shell around SimCore.
 *
 * Commands are applied as they arrive. A fixed-step accumulator driven by performance.now() runs the
 * core at SIM.hz; catch-up is capped so a backgrounded (throttled) tab drops time instead of
 * spiralling. After every pump that ran at least one tick, the latest SimSnapshot is posted with its
 * buffers transferred. Nothing here is meant to be imported by the main thread.
 */
import { SIM } from '../contracts/constants';
import type { SimSnapshot, WorkerMessage } from '../contracts/sim';
import { createSimCore } from './simCore';

/** The parts of DedicatedWorkerGlobalScope this shell uses (the project's lib is DOM, not WebWorker). */
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null;
  postMessage(message: SimSnapshot, transfer: Transferable[]): void;
  setInterval(handler: () => void, ms: number): number;
}

/** Most ticks run per pump; beyond this, elapsed time is discarded. */
const MAX_CATCH_UP_TICKS = 5;
/** Pump a little faster than the tick rate so ticks land close to schedule. */
const PUMP_MS = (SIM.dt * 1000) / 2;

const scope = globalThis as unknown as WorkerScope;
const core = createSimCore();
let last = performance.now();
let accumulator = 0;

let paused = false;

function post(): void {
  const s = core.snapshot();
  scope.postMessage(s, [
    s.surfaceK.buffer, s.coreK.buffer, s.scale01.buffer, s.workHardening.buffer, s.crack.buffer, s.burn.buffer,
    s.hardnessHRC.buffer, s.oxide01.buffer, s.magnetic01.buffer,
    ...Object.values(s.phases).map((values) => values.buffer),
  ]);
}

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'pause') paused = message.paused;
  else core.handle(message);
  // No ticks run while paused, so publish what the command changed (e.g. a fresh bar).
  if (paused || message.type === 'cut' || message.type === 'restore') post();
};

function pump(): void {
  const now = performance.now();
  if (paused) {
    last = now; // paused time never becomes simulated time
    return;
  }
  accumulator += Math.max(0, now - last) / 1000;
  last = now;
  let ticks = 0;
  while (accumulator >= SIM.dt && ticks < MAX_CATCH_UP_TICKS) {
    core.step();
    accumulator -= SIM.dt;
    ticks++;
  }
  if (accumulator >= SIM.dt) accumulator = 0; // too far behind: drop the backlog
  if (ticks > 0) post();
}

scope.setInterval(pump, PUMP_MS);
