/** What the reticle rests on in the rock, within a tool's reach: a face, a crack, a loose block, a drill hole, a prop. */
import * as THREE from 'three';
import type { RockHit } from '../../contracts/mining';
import { PLANES, type RockChunk, type Vec3 } from '../../contracts/rock';
import type { RockView } from '../../render/rock';
import type { AreaHost } from '../areas/area';

const REACH_M = 2.2;
/** A hole is found this far beside its mouth, or beside the wedge that stands out of it (m). */
const HOLE_EASY_M = 0.045;
const STANDS_OUT_M = 0.1;
/** This near the outline of a block's face there is a crack for a bar (m). */
const CRACK_M = 0.055;

const tuple = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];

/** Where a ray (from `eye` along unit `dir`) passes nearest to the segment from `a` to `b`: how far along it, and how far beside. */
export function passes(eye: THREE.Vector3, dir: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): { alongM: number; besideM: number } {
  const seg = b.clone().sub(a), away = eye.clone().sub(a);
  const len2 = seg.lengthSq(), k = seg.dot(dir), d = dir.dot(away), s = seg.dot(away);
  const cross = len2 - k * k;
  const t = Math.min(1, Math.max(0, cross > 1e-9 ? (s - k * d) / cross : 0));
  const point = seg.multiplyScalar(t).add(a);
  const alongM = Math.max(0, point.clone().sub(eye).dot(dir));
  return { alongM, besideM: point.distanceTo(dir.clone().multiplyScalar(alongM).add(eye)) };
}

export function createAim(host: AreaHost, view: RockView) {
  const { rock, camera } = host;
  const raycaster = new THREE.Raycaster();
  const centre = new THREE.Vector2();
  const [corner, a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  /** How far a hit lies from the outline of the block's face (m), as the shader draws it. */
  const outlineM = ({ object, face, point }: THREE.Intersection): number => {
    const { geometry } = object as THREE.Mesh;
    const edge = geometry.getAttribute('edge'), position = geometry.getAttribute('position');
    const at = object.worldToLocal(point.clone());
    THREE.Triangle.getBarycoord(at, a.fromBufferAttribute(position, face!.a), b.fromBufferAttribute(position, face!.b), c.fromBufferAttribute(position, face!.c), corner);
    let least = Infinity;
    for (let k = 0; k < 3; k++) least = Math.min(least, edge.getComponent(face!.a, k) * corner.x + edge.getComponent(face!.b, k) * corner.y + edge.getComponent(face!.c, k) * corner.z);
    return least * 4;
  };

  return {
    /** The rock along any line, for hanging a lamp or finding the face behind a pile of wood. */
    along(from: THREE.Vector3, dir: THREE.Vector3, farM: number): THREE.Intersection | null {
      raycaster.set(from, dir);
      raycaster.far = farM;
      return raycaster.intersectObject(view.solid, true)[0] ?? null;
    },
    /** `cracks`: say so when it rests on a crack, which only a bar asks. */
    look(cracks: boolean): RockHit | null {
      raycaster.setFromCamera(centre, camera);
      raycaster.far = REACH_M;
      const { origin, direction } = raycaster.ray;
      const hit = raycaster.intersectObject(view.group, true)[0];
      let distanceM = hit?.distance ?? REACH_M;
      const { holes, props } = rock.near();
      let on: RockHit['on'] | null = null;
      let point = hit?.point;
      for (const { id, at, dir, radiusM, wedge } of holes) {
        corner.fromArray(at);
        if (corner.distanceTo(origin) > REACH_M + 0.2) continue;
        const { alongM, besideM } = passes(origin, direction, a.fromArray(dir).multiplyScalar(wedge ? -STANDS_OUT_M : -0.01).add(corner), corner);
        if (besideM > radiusM + HOLE_EASY_M || alongM > distanceM + 0.06) continue;
        // The nearest hole to the middle of the view, of two that are close together.
        distanceM = Math.min(distanceM, alongM);
        on = { is: 'hole', hole: id, wedged: wedge !== null };
        point = new THREE.Vector3().fromArray(at);
      }
      if (!on) for (const { id, at, yaw, kind, widthM, heightM, thicknessM } of props) {
        for (const side of kind === 'set' ? [-1, 1] : [0]) {
          const out = side * (widthM - thicknessM) / 2;
          a.set(at[0] + Math.cos(yaw) * out, at[1], at[2] - Math.sin(yaw) * out);
          const { alongM, besideM } = passes(origin, direction, a, b.copy(a).setY(at[1] + heightM));
          if (besideM > thicknessM / 2 || alongM > distanceM) continue;
          distanceM = alongM;
          on = { is: 'prop', prop: id };
          point = direction.clone().multiplyScalar(alongM).add(origin);
        }
      }
      if (!point) return null;
      const hello = rock.hello();
      const face = hit?.face;
      const { body, chunk, shape, massKg } = (hit?.object.userData ?? {}) as { body?: number; chunk?: RockChunk; shape?: RockChunk; massKg?: number };
      const data = chunk ?? shape;
      const vertex = (face?.a ?? 0) * 4;
      if (!on && cracks && hit && body === undefined && outlineM(hit) < CRACK_M) on = { is: 'crack' };
      return {
        at: tuple(point), dir: tuple(direction), distanceM,
        normal: face ? tuple(face.normal.clone().applyQuaternion(hit!.object.quaternion)) : tuple(direction.clone().negate()),
        layer: hello?.layers[data?.ground[vertex] ?? 0] ?? '', plane: PLANES[data?.planes[hit?.faceIndex ?? 0] ?? 0]!,
        ore01: (data?.ground[vertex + 1] ?? 0) / 255, wet01: (data?.ground[vertex + 2] ?? 0) / 255,
        on: on ?? (body === undefined ? { is: 'rock' } : { is: 'body', body, massKg: massKg ?? 0 }),
      };
    },
  };
}
export type Aim = ReturnType<typeof createAim>;
