import { prepareSurfaces } from './world/textures';
import { createEngine } from './core/engine';
import { beginLoad, createIndexedDbSaves } from './core/save';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const hudRoot = document.querySelector<HTMLElement>('#hud')!;

try {
  const saves = createIndexedDbSaves();
  // Read the save while the textures load, but start its deadline only after them: they are decoded on this
  // thread, so a busy machine would otherwise time out a healthy store. A broken IndexedDB must not block the
  // game, so give up two seconds later. A save that could not be read is left alone, not overwritten.
  const load = beginLoad(saves);
  await prepareSurfaces();
  const loaded = await load.within(2000);
  if (!loaded.game && !loaded.writable()) console.warn('Ember & Vein: the save could not be read, so this session will not overwrite it.');
  const engine = createEngine(canvas, hudRoot, { saves, saved: loaded.game, canSave: () => loaded.writable() });
  if (import.meta.env.DEV) {
    void import('./core/debugHook').then(({ installDebugHook }) => installDebugHook(engine));
  }
  engine.start();
} catch (error) {
  console.error(error);
  hudRoot.textContent = 'Ember & Vein needs a desktop browser with WebGL2.';
  hudRoot.style.cssText = 'color:#DFD3BA;font:18px serif;display:grid;place-items:center';
}
