/**
 * A shader is compiled when the first thing that wears it is drawn, and the picture stands still meanwhile. What comes into
 * the world in the middle of play is therefore drawn once in the first frame, at no size.
 */
import { BufferGeometry, Float32BufferAttribute, Matrix4, type InstancedMesh, type Mesh } from 'three';

export function drawnOnce<T extends Mesh | InstancedMesh>(mesh: T): T {
  mesh.name = 'warm';
  mesh.frustumCulled = false;
  if ('isInstancedMesh' in mesh) mesh.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0));
  mesh.onAfterRender = () => void (mesh.visible = false);
  return mesh;
}
/** A triangle with nothing in it, coloured by its corners as the batches' pieces are. */
export function noShape(): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) g.setAttribute(name, new Float32BufferAttribute(3 * size, size));
  return g;
}
