/**
 * One of each thing that a scene shows later and that need not be in it when it is loaded: rock and what comes loose of it,
 * timber, holes, dust, a lit lamp, a forged bar, and what is carried in from the yard: pictured, painted in its points as
 * the old smith's tools are, or plain as the mine's own tools. It stays hidden in each scene, where `shaders.ts` draws it
 * once, unseen, so that no shader is made while the player walks. It is never freed: three drops a shader with the last
 * material that uses it.
 */
import * as THREE from 'three';
import { forge } from '../../forge';
import { createBilletView } from '../../render';
import type { RockView } from '../../render/rock';
import { createFittings, createLampModel, createMineAir, createVeil } from '../../world/mine';
import { dressed, matt } from '../../world/smelting/parts';
import { noShape } from '../../world/workshop/warm';

const nothingIn = (material: THREE.Material): THREE.Mesh => {
  const mesh = new THREE.Mesh(noShape(), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
/** The pictures of timber, leather and stone, which most of what the yard makes wears. */
function pictured(): THREE.Material {
  const picture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  picture.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: picture, normalMap: picture, roughnessMap: picture });
}

export function createAhead(view: RockView): THREE.Object3D {
  // All shadows share one material, and three asks which shader it needs only when a thing drawn once follows one drawn many
  // times. So the first after the fittings has a picture, and the first after the loose rock has none.
  // Ore in the barrow uses the same lit grit as the dressing stone, on both sides of the bend.
  const ore = dressed(new THREE.Mesh(noShape(), matt(0)), 'block', 0.28);
  ore.castShadow = ore.receiveShadow = true;
  const all = new THREE.Group().add(
    ore,
    createFittings().group, nothingIn(pictured()), view.primer(), nothingIn(matt(0)), nothingIn(new THREE.MeshStandardMaterial({ vertexColors: true })),
    createLampModel().object, createBilletView(forge.createMeshBuffers()).mesh, createMineAir().group, createVeil().mesh,
  );
  // Whoever looks for a thing by its name wants the one that is there.
  all.traverse((one) => void (one.name = ''));
  all.name = 'mine:ahead';
  all.visible = false;
  return all;
}
