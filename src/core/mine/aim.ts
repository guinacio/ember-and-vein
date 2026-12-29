/** What the reticle rests on in the rock, within a tool's reach: a face, a crack, a loose block, a drill hole, a prop. */
import * as THREE from 'three';
import type { RockHit } from '../../contracts/mining';
import { PLANES, type RockChunk, type Vec3 } from '../../contracts/rock';
import type { RockView } from '../../render/rock';
import { feetOf } from '../../world/mine';
import type { AreaHost } from '../areas/area';

const REACH_M = 2.2;
/** A hole is found this far beside its mouth, or beside the wedge that stands out of it (m). */
const HOLE_EASY_M = 0.045;
const STANDS_OUT_M = 0.1;
/** This near the outline of a block's face a hole runs along the crack there, for the rock as well (m). */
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
  const [corner, a, b] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const line = new THREE.Line3();

  /** How far a hit lies from the nearest crack round the face of its block (m). */
  const crackM = ({ object, faceIndex, point }: THREE.Intersection): number => {
    const { blocks, planes } = object.userData.chunk as RockChunk;
    const { geometry } = object as THREE.Mesh;
    const edge = geometry.getAttribute('edge'), position = geometry.getAttribute('position');
    const own = (t: number) => t >= 0 && t < planes.length && blocks[t] === blocks[faceIndex!] && planes[t] === planes[faceIndex!];
    let least = Infinity;
    const measure = (t: number) => {
      for (let k = 0; k < 3; k++) {
        // A side that is no outline is as far from all three corners as can be (`render/rock/shapes.ts`).
        if (edge.getComponent(t * 3 + k, k) >= 1) continue;
        line.set(a.fromBufferAttribute(position, t * 3 + (k + 1) % 3), b.fromBufferAttribute(position, t * 3 + (k + 2) % 3));
        least = Math.min(least, line.closestPointToPoint(point, true, corner).distanceTo(point));
      }
    };
    for (let t = faceIndex!; own(t); t--) measure(t);
    for (let t = faceIndex! + 1; own(t); t++) measure(t);
    return least;
  };

  const along = (from: THREE.Vector3, dir: THREE.Vector3, farM: number): THREE.Intersection | null => {
    raycaster.set(from, dir);
    raycaster.far = farM;
    return raycaster.intersectObject(view.solid, true)[0] ?? null;
  };

  return {
    /** The rock along any line, for hanging a lamp or finding the face behind a pile of wood. */
    along,
    /** Whether the eye has a clear line to a point, past the rock and all that lies loose. */
    sees(at: Readonly<{ x: number; y: number; z: number }>): boolean {
      const to = a.set(at.x, at.y, at.z).sub(camera.position), farM = to.length();
      raycaster.set(camera.position, to.normalize());
      raycaster.far = farM;
      return raycaster.intersectObject(view.group, true).length === 0;
    },
    /** A point so far out before what the reticle rests on, or in a narrow place the middle of it. */
    before({ at, normal }: RockHit, outM: number): Vec3 {
      const out = a.fromArray(normal), from = b.fromArray(at).addScaledVector(out, 0.01);
      const roomM = along(from, out, outM * 2)?.distance ?? Infinity;
      return tuple(from.addScaledVector(out, Math.min(outM, roomM / 2)));
    },
    /**
     * `tool`: for one that works on rock, which goes through a heap of loose stuff to the rock behind it, but not through a
     * block. `cracks`: say so when it rests on a crack, which only a drill asks.
     */
    look({ tool = false, cracks = false }: { tool?: boolean; cracks?: boolean } = {}): RockHit | null {
      raycaster.setFromCamera(centre, camera);
      raycaster.far = REACH_M;
      const { origin, direction } = raycaster.ray;
      const hit = raycaster.intersectObject(view.group, true).find(({ object }) => !(tool && object.userData.heap));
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
      if (!on) for (const prop of props) {
        const { id, at, heightM, thicknessM } = prop;
        for (const { x, z } of feetOf(prop)) {
          a.set(x, at[1], z);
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
      if (!on && cracks && hit && body === undefined && crackM(hit) < CRACK_M) on = { is: 'crack' };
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
