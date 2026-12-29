/**
 * What the mine will show that is not in it yet: solid rock, a lit lamp, a forged bar. (The found tools have the shader of
 * the old adit's plain parts.) It stays hidden in the mine's scene, and `minePlace.ts` draws it once, unseen, so that no
 * shader is made while the player walks. It is never freed: three drops a shader with the last material that uses it.
 */
import * as THREE from 'three';
import { forge } from '../../forge';
import { createBilletView } from '../../render';
import type { RockView } from '../../render/rock';
import { createLampModel } from '../../world/mine';

export function createAhead(view: RockView): THREE.Object3D {
  const all = new THREE.Group().add(view.primer(), createLampModel().object, createBilletView(forge.createMeshBuffers()).mesh);
  all.name = 'mine:ahead';
  all.visible = false;
  return all;
}
