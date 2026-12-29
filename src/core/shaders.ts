/** Shaders are made while a scene is loaded, not when the thing that wears one is first seen: the picture stands still meanwhile. */
import { DirectionalLight, HalfFloatType, PointLight, SpotLight, WebGLRenderTarget, type Object3D, type Scene } from 'three';
import type { Host } from './place';

/**
 * Draws the scene unseen, with all that is in it, hidden or off screen. What comes into it later has to have something of
 * its kind in there already. A shader depends on what is drawn into, so this is a target like the pipeline's. Drawn and
 * not only compiled, since `compile` leaves out the shadows'.
 */
export function makeShaders({ renderer, cameraRig }: Pick<Host, 'renderer' | 'cameraRig'>, scene: Scene): void {
  if (!('render' in renderer)) return;
  const were: [part: Object3D, visible: boolean, culled: boolean][] = [];
  scene.traverse((part) => {
    were.push([part, part.visible, part.frustumCulled]);
    part.visible = true;
    part.frustumCulled = false;
  });
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  // Twice: a shadow's shader depends on how many lights there are, and three counts them after the first one's shadows.
  for (let i = 0; i < 2; i++) renderer.render(scene, cameraRig.camera);
  renderer.setRenderTarget(was);
  target.dispose();
  for (const [part, visible, culled] of were) {
    Object.assign(part, { visible, frustumCulled: culled });
    // Shadows that are only drawn when something has changed now show what is hidden, too.
    if (part instanceof PointLight || part instanceof SpotLight || part instanceof DirectionalLight) part.shadow.needsUpdate = true;
  }
}
