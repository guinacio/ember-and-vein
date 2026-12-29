/**
 * Draw calls of a scene, counted from its graph by three's own rules, since a test has no renderer: what the camera sees,
 * and for each light that casts shadows what stands in its frustum. The full-screen passes after it are not counted.
 */
import * as THREE from 'three';

const materials = (mesh: THREE.Mesh) => [mesh.material].flat().filter((one) => one.visible).length;

export function sceneDraws(scene: THREE.Scene, camera: THREE.PerspectiveCamera): { seen: number; shadows: number; all: number } {
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const lights: (THREE.DirectionalLight | THREE.SpotLight)[] = [];
  scene.traverseVisible((part) => {
    if ((part instanceof THREE.DirectionalLight || part instanceof THREE.SpotLight) && part.castShadow) lights.push(part);
  });
  const count = (frustum: THREE.Frustum, casting: boolean) => {
    let draws = 0;
    scene.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh) || (casting && !part.castShadow)) return;
      if (part instanceof THREE.InstancedMesh && part.count === 0) return;
      if (!part.frustumCulled || frustum.intersectsObject(part)) draws += materials(part);
    });
    return draws;
  };
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const seen = count(view, false);
  const shadows = lights.reduce((sum, light) => {
    light.shadow.updateMatrices(light);
    return sum + count(light.shadow.getFrustum(), true);
  }, 0);
  return { seen, shadows, all: seen + shadows };
}
