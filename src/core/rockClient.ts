/** Main-thread handle on the rock worker: commands out, and everything near the player kept up to date. */
import type {
  RockAir, RockBody, RockChunk, RockCommand, RockEvent, RockHello, RockHole, RockOptions, RockSave, RockSnapshot,
} from '../contracts/rock';
import type { RockReply, RockRequest } from '../rock/serve';
import { chunkId } from './rockWalk';

/** What the rock last said of the ground near the player. Lists are replaced, never changed in place. */
export interface NearRock {
  readonly tick: number;
  readonly chunks: ReadonlyMap<number, RockChunk>;
  readonly bodies: readonly RockBody[];
  readonly holes: readonly RockHole[];
  readonly props: RockSnapshot['props'];
  readonly fires: RockSnapshot['fires'];
  readonly dust: RockSnapshot['dust'];
  readonly drips: RockSnapshot['drips'];
  readonly air: RockAir;
  readonly needleYaw: number;
}

export interface RockListener {
  /** In the order they happened, before `changed` for the same tick. */
  event?(event: RockEvent): void;
  /** `near` is up to date. `snapshot.chunks` and `dropped` say which chunks to draw again; those in `opens` look as before. */
  changed?(snapshot: RockSnapshot): void;
}

export interface RockClient {
  /** Gives the command's number, which comes back as `seq` in the events it caused. */
  send(command: RockCommand): number;
  /** Null until the worker has started. */
  hello(): RockHello | null;
  /** False when the hill in the save could not be read: this one is fresh, and the save must stay as it is. */
  readable(): boolean;
  near(): NearRock;
  /** A new listener first hears `changed` with every chunk there is, so a view can be built at any time. */
  subscribe(listener: RockListener): () => void;
  /** The rock broke, or its worker did: it answers nothing any more, and the last save must stay. */
  failed(): boolean;
  /** Awake, the rock's clock runs. Asleep, it only does what it is told. */
  awake(): boolean;
  setAwake(on: boolean): void;
  /** Every command has been handled and its events heard. */
  settled(): boolean;
  /** The hill as it is now. Ask only when `settled`. Rejects if the core failed: then the old save must stay. */
  save(): Promise<RockSave>;
}

/** The two calls of a `Worker` this uses, so that a test can run the other end in the same thread. */
export interface RockPort {
  postMessage(request: RockRequest): void;
  onmessage: ((event: { data: RockReply }) => void) | null;
}

const NOTHING: NearRock = {
  tick: 0, chunks: new Map(), bodies: [], holes: [], props: [], fires: [], dust: [], drips: [],
  air: { oxygen: 20.9, smoke01: 0, draught: [0, 0, 0] }, needleYaw: 0,
};

export function rockWorker(): RockPort {
  const worker = new Worker(new URL('../rock/rock.worker.ts', import.meta.url), { type: 'module' });
  const port = worker as RockPort;
  worker.onerror = (event) => port.onmessage?.({ data: { type: 'dead', why: event.message || 'its worker did not start' } });
  return port;
}

export function createRockClient(port: RockPort, options: RockOptions, saved?: RockSave): RockClient {
  const listeners = new Set<RockListener>();
  const chunks = new Map<number, RockChunk>();
  const waiting = new Map<number, { resolve(save: RockSave): void; reject(why: Error): void }>();
  let hello: RockHello | null = null;
  let near = NOTHING;
  let sent = 0;
  let handled = 0;
  let saves = 0;
  let failed: Error | null = null;
  let readable = true;
  let awake = false;

  const fail = (why: string) => {
    failed = new Error(`The rock failed: ${why}`);
    console.error(failed);
    for (const { reject } of waiting.values()) reject(failed);
    waiting.clear();
  };

  port.onmessage = ({ data: reply }) => {
    switch (reply.type) {
      case 'hello':
        hello = reply.hello;
        break;
      case 'tick': {
        const { snapshot, events } = reply;
        handled = snapshot.handled;
        for (const key of snapshot.dropped) chunks.delete(chunkId(...key));
        for (const chunk of snapshot.chunks) chunks.set(chunkId(...chunk.key), chunk);
        // The rock of these is as it was: only the ground in them has changed.
        for (const { key, open } of snapshot.opens) {
          const was = chunks.get(chunkId(...key));
          if (was) chunks.set(chunkId(...key), { ...was, open });
        }
        const { tick, bodies, holes, props, fires, dust, drips, air, needleYaw } = snapshot;
        // A body's mesh comes only when it is new: keep the last one with it.
        const meshes = new Map(near.bodies.map((body) => [body.id, body.mesh]));
        near = {
          tick, chunks, holes, props, fires, dust, drips, air, needleYaw,
          bodies: bodies.map((body) => (body.mesh || !meshes.get(body.id) ? body : { ...body, mesh: meshes.get(body.id)! })),
        };
        for (const event of events) for (const listener of listeners) listener.event?.(event);
        for (const listener of listeners) listener.changed?.(snapshot);
        break;
      }
      case 'saved':
        waiting.get(reply.id)?.resolve(reply.save);
        waiting.delete(reply.id);
        break;
      case 'failed':
        if (!hello && saved && readable) {
          readable = false;
          console.error(`The hill in the save could not be read: ${reply.why}`);
          port.postMessage({ type: 'start', options });
          break;
        }
        fail(reply.why);
        break;
      case 'dead':
        fail(reply.why);
        break;
    }
  };
  port.postMessage({ type: 'start', options, ...(saved ? { saved } : {}) });

  return {
    send(command) {
      port.postMessage({ type: 'command', seq: ++sent, command });
      return sent;
    },
    hello: () => hello,
    readable: () => readable,
    near: () => near,
    subscribe(listener) {
      listeners.add(listener);
      if (hello) listener.changed?.({ ...near, handled, chunks: [...chunks.values()], opens: [], dropped: [], bodies: [...near.bodies], holes: [...near.holes] });
      return () => listeners.delete(listener);
    },
    failed: () => failed !== null,
    awake: () => awake,
    setAwake(on) {
      if (on === awake) return;
      awake = on;
      port.postMessage({ type: 'awake', on });
    },
    settled: () => hello !== null && !failed && handled === sent,
    save: () => new Promise((resolve, reject) => {
      if (failed) return reject(failed);
      waiting.set(++saves, { resolve, reject });
      port.postMessage({ type: 'save', id: saves });
    }),
  };
}
