/** Main-thread handle on the smelting worker: commands out, and its whole state as it last said it. */
import type { SmeltReply, SmeltRequest } from '../../smelt/serve';
import type { SmeltCommand, SmeltEvent, SmeltState } from '../../smelt/types';

/** The two calls of a `Worker` this uses, so that a test can run the other end in the same thread. */
export interface SmeltPort {
  postMessage(request: SmeltRequest): void;
  onmessage: ((event: { data: SmeltReply }) => void) | null;
}

export interface SmeltClient {
  send(command: SmeltCommand): void;
  /** What burns and how, as last heard. Null until the worker has started. */
  state(): Readonly<SmeltState> | null;
  /** Every command has been handled and its events heard. */
  settled(): boolean;
  /** The core broke, or its worker did: what it held is only in the last save. */
  failed(): boolean;
  setAwake(on: boolean): void;
}

export function smeltWorker(): SmeltPort {
  const worker = new Worker(new URL('../../smelt/smelt.worker.ts', import.meta.url), { type: 'module' });
  const port = worker as SmeltPort;
  worker.onerror = (event) => port.onmessage?.({ data: { type: 'failed', why: event.message || 'its worker did not start' } });
  return port;
}

export function createSmeltClient(port: SmeltPort, saved: SmeltState | undefined, hear: (event: SmeltEvent) => void): SmeltClient {
  let state: SmeltState | null = null;
  let sent = 0, handled = 0;
  let failed = false, awake = false;
  port.onmessage = ({ data: reply }) => {
    if (reply.type === 'failed') {
      failed = true;
      console.error(`The furnaces failed: ${reply.why}`);
      return;
    }
    ({ handled, state } = reply.snapshot);
    reply.events.forEach(hear);
  };
  port.postMessage({ type: 'start', ...(saved ? { saved } : {}) });
  return {
    send(command) {
      sent++;
      port.postMessage({ type: 'command', command });
    },
    state: () => state,
    settled: () => state !== null && !failed && handled === sent,
    failed: () => failed,
    setAwake(on) {
      if (on === awake) return;
      awake = on;
      port.postMessage({ type: 'awake', on });
    },
  };
}
