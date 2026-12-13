import { prepareSurfaces } from './world/textures';
import { createEngine } from './core/engine';
import { createIndexedDbSaves, loadWithin } from './core/save';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const hudRoot = document.querySelector<HTMLElement>('#hud')!;

try {
  const saves = createIndexedDbSaves();
  // A broken IndexedDB must not block the game: give up on the save after about a second.
  const [, saved] = await Promise.all([prepareSurfaces(), loadWithin(saves, 1000)]);
  const engine = createEngine(canvas, hudRoot, { saves, saved });
  if (import.meta.env.DEV) {
    void import('./core/debugHook').then(({ installDebugHook }) => installDebugHook(engine));
  }
  engine.start();
} catch (error) {
  console.error(error);
  hudRoot.textContent = 'Ember & Vein needs a desktop browser with WebGL2.';
  hudRoot.style.cssText = 'color:#DFD3BA;font:18px serif;display:grid;place-items:center';
}
