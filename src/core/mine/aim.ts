/** What the reticle rests on in the rock, within a tool's reach: a face, a crack, a loose block, a drill hole, a prop. */
import * as THREE from 'three';
import type { RockHit } from '../../contracts/mining';
import { PLANES, type RockChunk, type RockSnapshot, type Vec3 } from '../../contracts/rock';
import { drawnAt, truly, type RockView } from '../../render/rock';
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

  /** Where each hole is seen, and on what, for as long as neither it nor that has changed. */
  const seats = new Map<number, { at: Vec3; dir: Vec3; on: unknown; seen: Vec3 }>();
  /** Where a true place on the rock is seen. */
  const seen = (id: number, at: Vec3, dir: Vec3): Vec3 => {
    const was = seats.get(id), look = [...view.solid.children, ...view.bodies.values()];
    const of = ({ userData }: THREE.Object3D) => userData.chunk ?? userData.shape;
    if (was && at.every((v, i) => v === was.at[i]) && dir.every((v, i) => v === was.dir[i]) && look.some((one) => of(one) === was.on)) return was.seen;
    for (const one of look) {
      const drawn = drawnAt(one, at, dir);
      if (!drawn) continue;
      const seen = tuple(drawn);
      seats.set(id, { at: [...at], dir: [...dir], on: of(one), seen });
      return seen;
    }
    // Its rock has just gone, and the next news of it will say so.
    seats.delete(id);
    return at;
  };

  const along = (from: THREE.Vector3, dir: THREE.Vector3, farM: number): THREE.Intersection | null => {
    raycaster.set(from, dir);
    raycaster.far = farM;
    return raycaster.intersectObject(view.solid, true)[0] ?? null;
  };

  return {
    /** The rock along any line, for hanging a lamp or finding the face behind a pile of wood. */
    along,
    /** The true place of what a line met: what the core is told. */
    truly: (hit: THREE.Intersection): THREE.Vector3 => truly(hit)?.at ?? hit.point,
    /** The rock changed: looks again where the holes in it are seen. */
    seat(holes: RockSnapshot['holes']): RockSnapshot['holes'] {
      const now = new Set(holes.map(({ id }) => id));
      for (const id of seats.keys()) if (!now.has(id)) seats.delete(id);
      return holes.map((hole) => ({ ...hole, at: seen(hole.id, hole.at, hole.dir) }));
    },
    /** Where the mouth of a hole is seen. */
    mouth: ({ id, at }: Pick<RockSnapshot['holes'][number], 'id' | 'at'>): Vec3 => seats.get(id)?.seen ?? at,
    /** Whether the eye has a clear line to a point, past the rock and all that lies loose. */
    sees(at: Readonly<{ x: number; y: number; z: number }>): boolean {
      const to = a.set(at.x, at.y, at.z).sub(camera.position), farM = to.length();
      raycaster.set(camera.position, to.normalize());
      raycaster.far = farM;
      return raycaster.intersectObject(view.group, true).length === 0;
    },
    /** A point so far out before what the reticle rests on, or in a narrow place the middle of it. */
    before({ at, seen = at, normal }: RockHit, outM: number): Vec3 {
      const out = a.fromArray(normal), from = b.fromArray(seen).addScaledVector(out, 0.01);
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
      const own = hit && truly(hit);
      let point = own?.at ?? hit?.point, seen = hit?.point;
      for (const { id, at, dir, radiusM, wedge } of holes) {
        corner.fromArray(seats.get(id)?.seen ?? at);
        if (corner.distanceTo(origin) > REACH_M + 0.2) continue;
        const { alongM, besideM } = passes(origin, direction, a.fromArray(dir).multiplyScalar(wedge ? -STANDS_OUT_M : -0.01).add(corner), corner);
        if (besideM > radiusM + HOLE_EASY_M || alongM > distanceM + 0.06) continue;
        // The nearest hole to the middle of the view, of two that are close together.
        distanceM = Math.min(distanceM, alongM);
        on = { is: 'hole', hole: id, wedged: wedge !== null };
        point = new THREE.Vector3().fromArray(at);
        seen = corner.clone();
      }
      if (!on) for (const prop of props) {
        const { id, at, heightM, thicknessM } = prop;
        for (const { x, z } of feetOf(prop)) {
          a.set(x, at[1], z);
          const { alongM, besideM } = passes(origin, direction, a, b.copy(a).setY(at[1] + heightM));
          if (besideM > thicknessM / 2 || alongM > distanceM) continue;
          distanceM = alongM;
          on = { is: 'prop', prop: id };
          seen = point = direction.clone().multiplyScalar(alongM).add(origin);
        }
      }
      if (!point || !seen) return null;
      const hello = rock.hello();
      const face = hit?.face;
      const { body, chunk, shape, massKg } = (hit?.object.userData ?? {}) as { body?: number; chunk?: RockChunk; shape?: RockChunk; massKg?: number };
      const data = chunk ?? shape;
      const vertex = (face?.a ?? 0) * 4;
      if (!on && cracks && hit && body === undefined && own && own.crackM < CRACK_M) on = { is: 'crack' };
      return {
        at: tuple(point), seen: tuple(seen), dir: tuple(direction), distanceM,
        normal: own ? tuple(own.normal) : face ? tuple(face.normal.clone().applyQuaternion(hit!.object.quaternion)) : tuple(direction.clone().negate()),
        layer: hello?.layers[data?.ground[vertex] ?? 0] ?? '', plane: PLANES[data?.planes[hit?.faceIndex ?? 0] ?? 0]!,
        ore01: (data?.ground[vertex + 1] ?? 0) / 255, wet01: (data?.ground[vertex + 2] ?? 0) / 255,
        on: on ?? (body === undefined ? { is: 'rock' } : { is: 'body', body, massKg: massKg ?? 0 }),
      };
    },
  };
}
export type Aim = ReturnType<typeof createAim>;
