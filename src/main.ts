import { prepareSurfaces } from './world/textures';
import { createEngine } from './core/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const hudRoot = document.querySelector<HTMLElement>('#hud')!;

try {
  await prepareSurfaces();
  const engine = createEngine(canvas, hudRoot);
  if (import.meta.env.DEV) {
    void import('./core/debugHook').then(({ installDebugHook }) => installDebugHook(engine));
  }
  engine.start();
} catch (error) {
  console.error(error);
  hudRoot.textContent = 'Ember & Vein needs a desktop browser with WebGL2.';
  hudRoot.style.cssText = 'color:#DFD3BA;font:18px serif;display:grid;place-items:center';
}
