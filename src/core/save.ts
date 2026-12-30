/**
 * Where saves live, and when the game writes one. IndexedDB keeps typed arrays as they are (structured clone);
 * the memory store does the same for tests. Nothing here may throw into the frame loop.
 */
import type { SaveGame, SaveStore } from '../contracts/save';
import type { PieceLocation } from '../contracts/workpiece';
import { parseSave } from '../game/save';

export const SAVE_DB = { name: 'ember-and-vein', store: 'saves', key: 'current' } as const;
/** A save nobody could read is kept under its key with this and the time behind it. It is never deleted by the game. */
export const ASIDE = '-unread-';

/** Where one kind of save is kept. `load` gives null when there is none, and rejects when it cannot be read. */
export interface Saves<T> {
  load(): Promise<T | null>;
  /** Copies `game` before returning. */
  save(game: T): Promise<void>;
  clear(): Promise<void>;
}

/** One raw record of the database. */
export interface RawRecord {
  read(): Promise<unknown>;
  write(value: unknown): Promise<void>;
  clear(): Promise<void>;
  /** Moves it out of the way under a key of its own, in one step: it is never in neither place. */
  setAside(): Promise<void>;
}

/** A store that refuses anything `parseSave` rejects, and sets it aside so the next start is fresh. */
function checked(raw: RawRecord): SaveStore {
  return {
    async load() {
      const value = await raw.read();
      if (value === undefined) return null;
      const game = parseSave(value);
      // Rejects when it cannot be moved: the game then never writes over it (`beginLoad`).
      if (!game) {
        await raw.setAside();
        console.warn('Ember & Vein: a save could not be read. It was set aside, not deleted, and the forge starts fresh.');
      }
      return game;
    },
    save: (game) => raw.write(game),
    clear: () => raw.clear(),
  };
}

/** Free forge's save. */
export const createIndexedDbSaves = (factory?: IDBFactory): SaveStore => checked(indexedDbRecord(SAVE_DB.key, factory));

export function indexedDbRecord(key: string, factory: IDBFactory | undefined = globalThis.indexedDB): RawRecord {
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
  return {
    read: () => run('readonly', (store) => store.get(key)),
    write: (game) => {
      // `put` clones only once the database is open. Copy now, so a blow or cut in the meantime is not saved
      // with heat from before it (the SaveStore contract).
      const copy = structuredClone(game);
      return run('readwrite', (store) => store.put(copy, key)).then(() => {});
    },
    clear: () => run('readwrite', (store) => store.delete(key)).then(() => {}),
    setAside: () => run('readwrite', (store) => {
      const got = store.get(key);
      got.onsuccess = () => {
        if (got.result === undefined) return;
        store.put(got.result, `${key}${ASIDE}${new Date().toISOString()}`);
        store.delete(key);
      };
      return got;
    }).then(() => {}),
  };
}

/** In memory, for tests. `initial` is stored as given, so tests can plant a malformed save. */
export function createMemorySaves(initial?: unknown): SaveStore & { raw(): unknown; aside(): readonly unknown[] } {
  let value = initial;
  const aside: unknown[] = [];
  return {
    ...checked({
      read: async () => (value === undefined ? undefined : structuredClone(value)),
      write: async (game) => void (value = structuredClone(game)),
      clear: async () => void (value = undefined),
      setAside: async () => {
        aside.push(value);
        value = undefined;
      },
    }),
    raw: () => value,
    aside: () => aside,
  };
}

export interface LoadResult<T = SaveGame> {
  /** The save to resume, or null to start fresh. */
  game: T | null;
  /**
   * Whether the game may write saves. A load that failed, or gave up while still pending, may have left a save
   * unread, and a fresh game must never write over it. After a timeout this turns true only if the late load
   * finds the store empty.
   */
  writable(): boolean;
}

/**
 * Starts reading the save at once. `within(ms)` then waits at most `ms` more, so a broken or slow store never
 * blocks the game. It gives up with `game: null` on a timeout or any failure, and then keeps saving switched off
 * unless the store turns out to be empty.
 *
 * The deadline starts at `within`, not at `beginLoad`: the textures are decoded on the main thread first, and a
 * busy machine must not turn that work into a timeout (which once started a fresh game over a good save).
 */
export function beginLoad<T>(saves: Pick<Saves<T>, 'load'>) {
  let outcome: 'pending' | 'empty' | 'found' | 'failed' = 'pending';
  // Even a store that throws synchronously must not reach the caller.
  const loading = Promise.resolve().then(() => saves.load()).then(
    (game) => {
      outcome = game ? 'found' : 'empty';
      return game;
    },
    () => {
      outcome = 'failed';
      return null;
    },
  );
  return {
    async within(ms: number): Promise<LoadResult<T>> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), ms)));
      const first = await Promise.race([loading, late]);
      clearTimeout(timer);
      if (first === 'late') return { game: null, writable: () => outcome === 'empty' };
      return { game: first, writable: () => outcome !== 'failed' };
    },
  };
}

/** `beginLoad(saves).within(ms)`: start reading and wait at most `ms`. */
export const loadWithin = (saves: SaveStore, ms: number): Promise<LoadResult> => beginLoad(saves).within(ms);

export interface AutosaveOptions<T> {
  saves: Pick<Saves<T>, 'save'>;
  /** A save of the game now, or null while the worker has no snapshot of the current piece. */
  collect(): T | null;
  /** Seconds, monotonic. */
  now(): number;
  /** False while saving is switched off (see `LoadResult.writable`). Pending saves wait for it. Default: always. */
  writable?(): boolean;
  /** Delay after the first unsaved change to the piece. */
  afterChangeS?: number;
  /** Interval while the window is active. */
  everyS?: number;
  /** docs/18 Q2: interval while the window is active and the piece is changing on its own (`tick`'s `fast`). */
  fastEveryS?: number;
}

/** docs/18 Q2: a bar hotter than this (K) at its hottest surface is still changing on its own, so it saves often. */
export const FAST_SAVE_ABOVE_K = 400;
/** Where a piece changes on its own whatever its heat: the quenches and the temper plate. */
const FAST_SAVE_AT: readonly PieceLocation[] = ['tub', 'oil', 'plate'];

/**
 * docs/18 Q2: whether the piece is changing on its own, so a reload would otherwise bring back a stale moment: in the
 * tub, the oil or on the plate, or its hottest surface above `FAST_SAVE_ABOVE_K`.
 */
export function savesFast(location: PieceLocation, surfaceK: ArrayLike<number> | null): boolean {
  if (FAST_SAVE_AT.includes(location)) return true;
  if (!surfaceK) return false;
  for (let i = 0; i < surfaceK.length; i++) if (surfaceK[i]! > FAST_SAVE_ABOVE_K) return true;
  return false;
}

/**
 * Saves about a second after the piece changes, every ten seconds while the window is active (every second while
 * `tick` is told the piece is changing on its own: docs/18 Q2), and at once when focus is lost or the page is hidden.
 * A save that cannot be collected yet waits for the next tick.
 */
export type Autosave = ReturnType<typeof createAutosave>;

export function createAutosave<T>({
  saves, collect, now, writable = () => true, afterChangeS = 1, everyS = 10, fastEveryS = 1,
}: AutosaveOptions<T>) {
  let changedDue: number | null = null;
  let savedAt = now();
  let flushing = false;

  const attempt = (): boolean => {
    if (!writable()) return false;
    const game = collect();
    if (!game) return false;
    saves.save(game).catch(() => {});
    flushing = false;
    changedDue = null;
    savedAt = now();
    return true;
  };

  return {
    changed() {
      changedDue ??= now() + afterChangeS;
    },
    /** `fast`: the piece is changing on its own (`savesFast`), so the periodic save comes every `fastEveryS`. */
    tick(active: boolean, fast = false) {
      const t = now();
      const periodicDue = savedAt + (fast ? fastEveryS : everyS);
      if (flushing || (changedDue !== null && t >= changedDue) || (active && t >= periodicDue)) attempt();
    },
    flush() {
      if (!attempt()) flushing = true;
    },
  };
}
