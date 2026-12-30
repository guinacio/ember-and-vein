/** Rock worker: `serveRock` on a real worker's scope and clock. Never imported by the main thread. */
import { createRockCore } from './index';
import { serveRock, type RockReply, type RockRequest } from './serve';

/** The parts of DedicatedWorkerGlobalScope this shell uses (the project's lib is DOM, not WebWorker). */
interface WorkerScope {
  onmessage: ((event: MessageEvent<RockRequest>) => void) | null;
  postMessage(message: RockReply, transfer: Transferable[]): void;
  setInterval(handler: () => void, ms: number): number;
}

const scope = globalThis as unknown as WorkerScope;
const server = serveRock(createRockCore, (reply, transfer) => scope.postMessage(reply, transfer));
scope.onmessage = (event) => server.receive(event.data);
let last = performance.now();
scope.setInterval(() => {
  const now = performance.now();
  server.elapse((now - last) / 1000);
  last = now;
}, 25);
