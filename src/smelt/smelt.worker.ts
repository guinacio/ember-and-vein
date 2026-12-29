/** Smelting worker: `serveSmelt` on a real worker's scope and clock. Never imported by the main thread. */
import { serveSmelt, type SmeltReply, type SmeltRequest } from './serve';

/** The parts of DedicatedWorkerGlobalScope this shell uses (the project's lib is DOM, not WebWorker). */
interface WorkerScope {
  onmessage: ((event: MessageEvent<SmeltRequest>) => void) | null;
  postMessage(message: SmeltReply): void;
  setInterval(handler: () => void, ms: number): number;
}

const scope = globalThis as unknown as WorkerScope;
const server = serveSmelt((reply) => scope.postMessage(reply));
scope.onmessage = (event) => server.receive(event.data);
let last = performance.now();
scope.setInterval(() => {
  const now = performance.now();
  server.elapse((now - last) / 1000);
  last = now;
}, 25);
