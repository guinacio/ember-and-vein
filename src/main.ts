import { prepareSurfaces } from './world/textures';
import { createEngine, type EngineOptions } from './core/engine';
import { createJourneySaves } from './core/areas/journeySaves';
import { changeMode, readMode } from './core/mode';
import { beginLoad, createIndexedDbSaves, type Saves } from './core/save';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const hudRoot = document.querySelector<HTMLElement>('#hud')!;

/** `localStorage`, or undefined where the browser blocks it. */
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
})();

/** Loads one game's save while the surfaces are made. */
async function open<T, S extends Saves<T>>(saves: S & Saves<T>) {
  // Read the save while the textures load, but start its deadline only after them: they are decoded on this
  // thread, so a busy machine would otherwise time out a healthy store. A broken IndexedDB must not block the
  // game, so give up two seconds later. A save that could not be read is left alone, not overwritten.
  const load = beginLoad<T>(saves);
  await prepareSurfaces();
  const loaded = await load.within(2000);
  if (!loaded.game && !loaded.writable()) console.warn('Ember & Vein: the save could not be read, so this session will not overwrite it.');
  return { saves, saved: loaded.game, canSave: () => loaded.writable() };
}

try {
  const mode = readMode(window.location.search, storage);
  const game: EngineOptions['game'] = mode === 'journey'
    ? { mode, from: await open(createJourneySaves()) }
    : { mode, from: await open(createIndexedDbSaves()) };
  const engine = createEngine(canvas, hudRoot, { game, storage, choose: (other) => changeMode(other, window.location, storage) });
  if (import.meta.env.DEV) {
    void import('./core/debugHook').then(({ installDebugHook }) => installDebugHook(engine));
  }
  engine.start();
} catch (error) {
  console.error(error);
  hudRoot.textContent = 'Ember & Vein needs a desktop browser with WebGL2.';
  hudRoot.style.cssText = 'color:#DFD3BA;font:18px serif;display:grid;place-items:center';
}
