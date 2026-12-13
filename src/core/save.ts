/**
 * Where saves live, and when the game writes one. IndexedDB keeps typed arrays as they are (structured clone);
 * the memory store does the same for tests. Nothing here may throw into the frame loop.
 */
import type { SaveGame, SaveStore } from '../contracts/save';
import { parseSave } from '../game/save';

export const SAVE_DB = { name: 'ember-and-vein', store: 'saves', key: 'current' } as const;

/** The raw record behind a store. */
interface RawSaves {
  read(): Promise<unknown>;
  write(game: SaveGame): Promise<void>;
  clear(): Promise<void>;
}

/** A store that refuses anything `parseSave` rejects, and clears it so the next start is fresh. */
function checked(raw: RawSaves): SaveStore {
  return {
    async load() {
      const value = await raw.read();
      if (value === undefined) return null;
      const game = parseSave(value);
      if (!game) await raw.clear().catch(() => {});
      return game;
    },
    save: (game) => raw.write(game),
    clear: () => raw.clear(),
  };
}

export function createIndexedDbSaves(factory: IDBFactory | undefined = globalThis.indexedDB): SaveStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => db ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (!factory) throw new Error('IndexedDB is not available');
    const request = factory.open(SAVE_DB.name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(SAVE_DB.store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const run = <T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>) =>
    open().then((database) => new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(SAVE_DB.store, mode);
      const request = op(transaction.objectStore(SAVE_DB.store));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    }));
  return checked({
    read: () => run('readonly', (store) => store.get(SAVE_DB.key)),
    write: (game) => run('readwrite', (store) => store.put(game, SAVE_DB.key)).then(() => {}),
    clear: () => run('readwrite', (store) => store.delete(SAVE_DB.key)).then(() => {}),
  });
}

/** In memory, for tests. `initial` is stored as given, so tests can plant a malformed save. */
export function createMemorySaves(initial?: unknown): SaveStore & { raw(): unknown } {
  let value = initial;
  return {
    ...checked({
      read: async () => (value === undefined ? undefined : structuredClone(value)),
      write: async (game) => void (value = structuredClone(game)),
      clear: async () => void (value = undefined),
    }),
    raw: () => value,
  };
}

/** The saved game, or null after `ms` or on any failure, so a broken store never blocks the game. */
export async function loadWithin(saves: SaveStore, ms: number): Promise<SaveGame | null> {
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
  // Even a store that throws synchronously must not reach the caller.
  const loaded = Promise.resolve().then(() => saves.load()).catch(() => null);
  return Promise.race([loaded, late]);
}

export interface AutosaveOptions {
  saves: SaveStore;
  /** A save of the game now, or null while the worker has no snapshot of the current piece. */
  collect(): SaveGame | null;
  /** Seconds, monotonic. */
  now(): number;
  /** Delay after the first unsaved change to the piece. */
  afterChangeS?: number;
  /** Interval while the window is active. */
  everyS?: number;
}

/**
 * Saves about a second after the piece changes, every ten seconds while the window is active, and at once when
 * focus is lost or the page is hidden. A save that cannot be collected yet waits for the next tick.
 */
export function createAutosave({ saves, collect, now, afterChangeS = 1, everyS = 10 }: AutosaveOptions) {
  let changedDue: number | null = null;
  let periodicDue = now() + everyS;
  let flushing = false;

  const attempt = (): boolean => {
    const game = collect();
    if (!game) return false;
    saves.save(game).catch(() => {});
    flushing = false;
    changedDue = null;
    periodicDue = now() + everyS;
    return true;
  };

  return {
    changed() {
      changedDue ??= now() + afterChangeS;
    },
    tick(active: boolean) {
      const t = now();
      if (flushing || (changedDue !== null && t >= changedDue) || (active && t >= periodicDue)) attempt();
    },
    flush() {
      if (!attempt()) flushing = true;
    },
  };
}
